import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Executor } from "../agent/executor.js"
import { HouseLoop } from "../agent/loop.js"
import { emptyLoopSnapshot, type LoopSnapshot } from "../agent/loop-state.js"
import type { Planner } from "../agent/planner.js"
import { createStatusBoard, type WorkStatus } from "../agent/work-status.js"
import type { Computer } from "../computer/computer.js"
import { jpegSize } from "../computer/jpeg-size.js"
import { VIEWPORT_HEIGHT, VIEWPORT_WIDTH } from "../config.js"
import { GRACE_MS, graceOpen } from "../domain/grace.js"
import { createHouseEmit } from "../house/emit.js"
import { applyInbound, type HouseSettings, type InboundCtx } from "../house/inbound.js"
import { createConversationStore, type ConversationSnapshot } from "../store/conversation-store.js"
import { Vault, loadKey } from "../vault/vault.js"
import type { Scheduler, StepMessage } from "./queue.js"
import type { CloudStore } from "./store.js"

/** Everything the cloud house keeps between function calls. One Redis value. */
export type CloudState = {
  v: 1
  house: HouseSettings
  loop: LoopSnapshot
  conversation: ConversationSnapshot
  status: WorkStatus | null
  /** Last house activity. The grace check closes the browser GRACE_MS after it. */
  lastActivityMs: number
  /** Id of the latest round queued. A round message with any other id is stale. */
  roundId: number
  /** When round `roundId` was queued; null once that round has started. */
  lastRoundQueuedAt: number | null
}

export type CloudEnv = {
  store: CloudStore
  scheduler: Scheduler
  /** Must not connect: the loop wakes the computer when it needs the browser. */
  makeComputer: () => Promise<Computer>
  brain: () => { planner: Planner; executor: Executor }
  now?: () => number
  /** False when the deployment has no model key. Defaults to true. */
  canThink?: boolean
}

/** Longer than the function maxDuration (300 s), so a slow round keeps the lock to the end. */
export const LOCK_TTL_MS = 310_000
export const BUSY_RETRY_MS = 2000
/** A round queued longer ago than this, and not started, is presumed lost. */
export const LOST_ROUND_MS = 60_000

type OutEvent = { type: string; [k: string]: unknown }

type Held = {
  loop: HouseLoop
  computer: Computer
  state: CloudState
  /** The time this call started. */
  now: number
  /** `state.lastActivityMs` as loaded, before this call touched it. */
  loadedActivityMs: number
  /** Set when the loop asked for a round (`schedule`, or `step()` returned "again"). */
  queueRound: boolean
}

type Job = {
  /** Checked on the loaded state, before anything runs. False: touch nothing. */
  admit?(state: CloudState): boolean
  /** Apply the page messages waiting in the inbox. */
  inbox: boolean
  /** Queue a grace check after saving. Off for the grace check itself, so it never loops. */
  graceAfter: boolean
  body(h: Held): Promise<void>
}

type Outcome = "busy" | "skipped" | "lost" | "saved"

function freshState(nowMs: number): CloudState {
  return {
    v: 1,
    house: { language: "en", level: 2 },
    loop: emptyLoopSnapshot("en", 2, nowMs),
    conversation: { id: "conversation_house", messages: [], missions: [], updatedAt: nowMs },
    status: null,
    lastActivityMs: nowMs,
    roundId: 0,
    lastRoundQueuedAt: null,
  }
}

/**
 * Process the inbox now if the house is free; otherwise queue a `kick` to try again.
 * Also re-queues a round the queue lost: the loop has a round scheduled, but it was
 * queued more than LOST_ROUND_MS ago and never started.
 */
export async function kick(env: CloudEnv): Promise<void> {
  const outcome = await withHouse(env, {
    inbox: true,
    graceAfter: true,
    async body(h) {
      if (h.queueRound || !h.loop.snapshot().roundScheduled) return
      const queuedAt = h.state.lastRoundQueuedAt
      if (queuedAt === null || h.now - queuedAt > LOST_ROUND_MS) h.queueRound = true
    },
  })
  if (outcome === "busy") await env.scheduler.send({ kind: "kick" }, BUSY_RETRY_MS)
}

/** Queue consumer body: one round, a kick, or a grace check. */
export async function runStep(env: CloudEnv, message: StepMessage): Promise<void> {
  if (message.kind === "kick") {
    await kick(env)
    return
  }
  if (message.kind === "grace") {
    // A busy house is changing, and will queue its own grace check: drop this one.
    await withHouse(env, {
      inbox: false,
      graceAfter: false,
      async body(h) {
        // Judge by the activity before this call: an abort just now must not reopen the window.
        if (graceOpen(h.now, h.loadedActivityMs)) return
        if (h.loop.mission?.status === "running") return
        await h.computer.close()
      },
    })
    return
  }
  const outcome = await withHouse(env, {
    // Only the round last queued runs, once: a duplicate or superseded delivery is ignored.
    admit: (state) => state.roundId === message.roundId && state.lastRoundQueuedAt !== null,
    inbox: true,
    graceAfter: true,
    async body(h) {
      h.state.lastRoundQueuedAt = null
      await h.loop.supervise()
      if ((await h.loop.step()) === "again") h.queueRound = true
    },
  })
  if (outcome === "busy") await env.scheduler.send(message, BUSY_RETRY_MS)
}

/**
 * The only place the cloud house changes. Under the lock: load, build the loop, abort a
 * quiet mission, apply the inbox, run the job, flush the emitter (and so the conversation
 * saves), save the state (fenced by the lock token), then the screen and the events.
 * `finally`: detach the browser, then unlock. Queue messages go out after the unlock,
 * so a round queued with no delay does not find the lock still held.
 */
async function withHouse(env: CloudEnv, job: Job): Promise<Outcome> {
  const token = await env.store.lock(LOCK_TTL_MS)
  if (!token) return "busy"
  const clock = env.now ?? Date.now
  const outgoing: Array<{ message: StepMessage; delayMs: number }> = []
  let computer: Computer | null = null
  let vaultDir: string | null = null
  let outcome: Outcome
  try {
    const now = clock()
    const loaded = await env.store.loadState<CloudState>()
    const state: CloudState = { ...freshState(now), ...loaded }
    if (job.admit && !job.admit(state)) return "skipped"

    computer = await env.makeComputer()
    let latestConversation = state.conversation
    const conversation = createConversationStore(state.conversation, async (snapshot) => {
      latestConversation = snapshot
    })
    const status = createStatusBoard(state.status)
    // The vault is not in the cloud yet: an empty one per call, with a throwaway key.
    vaultDir = mkdtempSync(join(tmpdir(), "opero-cloud-vault-"))
    const vault = new Vault(join(vaultDir, "vault.json"), loadKey(randomBytes(32).toString("base64")))
    const outbox: OutEvent[] = []
    const flags = { queueRound: false }

    const touchActivity = () => {
      state.lastActivityMs = clock()
      loop.touchActivity(state.lastActivityMs)
    }
    const houseEmit = createHouseEmit({
      conversation,
      broadcast: (event) => outbox.push(event),
      touchActivity,
      persist: () => undefined,
      getMission: () => loop.mission,
    })
    const { planner, executor } = env.brain()
    const loop = new HouseLoop({
      planner,
      executor,
      computer,
      vault,
      level: state.house.level,
      language: state.house.language,
      emit: houseEmit.emit,
      status,
      recentThread: () => conversation.recentThread(),
      schedule: () => {
        flags.queueRound = true
      },
      now: clock,
    })
    loop.restore(state.loop)

    const held: Held = {
      loop,
      computer,
      state,
      now,
      loadedActivityMs: state.lastActivityMs,
      get queueRound() {
        return flags.queueRound
      },
      set queueRound(value) {
        flags.queueRound = value
      },
    }

    loop.abortIfQuiet(now)

    if (job.inbox) {
      const ctx: InboundCtx = {
        loop,
        computer,
        vault,
        get house() {
          return state.house
        },
        setHouse(next) {
          state.house = { level: next.level, language: next.language }
        },
        canThink: env.canThink ?? true,
        workStatus: status,
        reply: (event) => outbox.push(event as OutEvent),
        broadcast: (event) => outbox.push(event as OutEvent),
        touchActivity,
        persist: () => undefined,
      }
      for (const event of await env.store.drainInbox()) await applyInbound(ctx, event)
    }

    await job.body(held)
    await houseEmit.flush()

    const shot = await computer.screenshot().catch(() => Buffer.alloc(0))

    state.loop = loop.snapshot()
    state.status = status.get()
    state.conversation = latestConversation
    if (flags.queueRound) {
      state.roundId += 1
      state.lastRoundQueuedAt = clock()
    }
    if (!(await env.store.saveState(state, token))) return "lost"

    if (shot.length > 0) {
      const size = jpegSize(shot) ?? { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT }
      await env.store.saveScreen({ image: shot.toString("base64"), width: size.width, height: size.height })
    }
    await env.store.appendEvents(outbox)
    if (flags.queueRound) outgoing.push({ message: { kind: "round", roundId: state.roundId }, delayMs: 0 })
    if (job.graceAfter) outgoing.push({ message: { kind: "grace" }, delayMs: GRACE_MS + 1000 })
    outcome = "saved"
  } finally {
    if (computer) await computer.detach().catch(() => undefined)
    if (vaultDir) rmSync(vaultDir, { recursive: true, force: true })
    await env.store.unlock(token)
  }
  for (const { message, delayMs } of outgoing) await env.scheduler.send(message, delayMs)
  return outcome
}
