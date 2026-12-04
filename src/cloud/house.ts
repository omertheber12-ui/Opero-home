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
import { MISSION_ABORT_MS, SAVED_LIST_CAP, VIEWPORT_HEIGHT, VIEWPORT_WIDTH } from "../config.js"
import { GRACE_MS, graceOpen } from "../mission-rules.js"
import { logCloud } from "../log/cloud-log.js"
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
  /** When the latest grace check queued is due; null when none is pending. */
  graceDueAt: number | null
}

export type CloudEnv = {
  store: CloudStore
  scheduler: Scheduler
  /** Must not connect: the loop wakes the computer when it needs the browser. */
  makeComputer: () => Promise<Computer>
  brain: () => { planner: Planner; executor: Executor }
  now?: () => number
  /** Optional test override. Production omits this; the cloud house is always ready. */
  canThink?: boolean
}

/** Longer than the function maxDuration (300 s), so a slow round keeps the lock to the end. */
export const LOCK_TTL_MS = 310_000
/** A round queued longer ago than this, and not started, is presumed lost. */
export const LOST_ROUND_MS = 60_000
/** At most one stale-round check per this long, however many pages poll. */
export const RECOVER_THROTTLE_MS = 15_000
/** A fresh kick that finds the house busy joins a retry chain started this recently. */
export const KICK_CLAIM_MS = 3000
/** Busy retry delays by attempt: 2, 4, 8, then 15 s. */
export const BACKOFF_MS = [2000, 4000, 8000, 15_000] as const
/** A grace check that finds the house busy tries once more after this. */
export const GRACE_RETRY_MS = 30_000
export const DETACH_TIMEOUT_MS = 5000
/** Delay of the kick that follows a requeue of the inbox. */
export const BUSY_KICK_MS = 2000
export const RESET_MESSAGE = "I had to reset my memory after an update."
/** Store key of the latest work status (JSON), read by every poll. */
export const WORK_STATUS_KEY = "work-status"
/** The saved thread keeps this many messages; missions keep SAVED_LIST_CAP. Bounds the Redis value. */
export const CONVERSATION_MESSAGES_CAP = 200

function capConversation(conversation: ConversationSnapshot): ConversationSnapshot {
  return {
    ...conversation,
    messages: conversation.messages.slice(-CONVERSATION_MESSAGES_CAP),
    missions: conversation.missions.slice(-SAVED_LIST_CAP),
  }
}

const USER_INPUT = new Set(["click", "scroll", "type", "press"])

export function backoffMs(attempt: number): number {
  return BACKOFF_MS[Math.min(Math.max(attempt, 1), BACKOFF_MS.length) - 1]
}

type OutEvent = { type: string; [k: string]: unknown }

type Held = {
  loop: HouseLoop
  computer: Computer
  state: CloudState
  /** The time this call started. */
  now: number
  /** `state.lastActivityMs` as loaded, before this call touched it. */
  loadedActivityMs: number
  /** Whether a round will be queued (the loop asked, or the job decided). */
  readonly roundRequested: boolean
  requestRound(delayMs?: number): void
  /** Queue a grace check due at `dueAt`, unless one is still pending. */
  armGrace(dueAt: number): void
}

type Job = {
  /** Checked on the loaded state, before anything runs. False: touch nothing. */
  admit?(state: CloudState): boolean
  /** Apply the page messages waiting in the inbox. */
  inbox: boolean
  /**
   * A kick: free the `kick-pending` claim before draining, so a line sent after this drain
   * starts its own retry chain instead of trusting one that has already run.
   */
  unclaimKick?: boolean
  /** Arm a grace check after the job. Off for the grace check itself, which arms its own. */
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
    graceDueAt: null,
  }
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function isUserInput(event: unknown): boolean {
  if (!event || typeof event !== "object") return false
  const type = (event as { type?: unknown }).type
  return typeof type === "string" && USER_INPUT.has(type)
}

async function withTimeout(work: Promise<unknown>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms)
  })
  try {
    await Promise.race([
      work.catch((err) => {
        logCloud({ level: "warn", where: "house.detach", message: "detach failed", err })
        return undefined
      }),
      timeout,
    ])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Process the inbox now if the house is free. Also re-queues a round the queue lost: the
 * loop has a round scheduled, but it was queued more than LOST_ROUND_MS ago and never started.
 * Busy: retry with backoff. A fresh kick (attempt 0) starts a retry chain only if no other
 * kick started one in the last KICK_CLAIM_MS; that chain drains this kick's lines too.
 * Retries (attempt >= 1) skip the claim, or the chain's own claim would end it.
 */
export async function kick(env: CloudEnv, attempt = 0): Promise<void> {
  const outcome = await withHouse(env, {
    inbox: true,
    unclaimKick: true,
    graceAfter: true,
    async body(h) {
      if (h.roundRequested || !h.loop.roundIsScheduled) return
      const queuedAt = h.state.lastRoundQueuedAt
      if (queuedAt === null || h.now - queuedAt > LOST_ROUND_MS) h.requestRound()
    },
  })
  if (outcome !== "busy") return
  if (attempt === 0 && !(await env.store.claim("kick-pending", KICK_CLAIM_MS))) return
  await env.scheduler.send({ kind: "kick", attempt: attempt + 1 }, backoffMs(attempt + 1))
}

/**
 * Recovery while the user only watches. Task 7's events endpoint calls this on each poll.
 * Kicks when a queued round is lost, or when lines wait in the inbox with nothing to drain them.
 * Throttled, and reads without the lock: it only sends a kick, which checks again under the lock.
 */
export async function recoverIfStale(env: CloudEnv): Promise<void> {
  if (!(await env.store.claim("recover", RECOVER_THROTTLE_MS))) return
  const state = await env.store.loadState<Partial<CloudState>>()
  const queuedAt = state?.lastRoundQueuedAt
  const lostRound =
    state?.loop?.roundScheduled === true &&
    typeof queuedAt === "number" &&
    (env.now ?? Date.now)() - queuedAt > LOST_ROUND_MS
  if (lostRound || (await env.store.inboxLength()) > 0) await env.scheduler.send({ kind: "kick" }, 0)
}

/** Queue consumer body: one round, a kick, or a grace check. */
export async function runStep(env: CloudEnv, message: StepMessage): Promise<void> {
  if (message.kind === "kick") {
    await kick(env, message.attempt ?? 0)
    return
  }
  if (message.kind === "grace") {
    const outcome = await withHouse(env, {
      inbox: false,
      graceAfter: false,
      async body(h) {
        // This check (or a lost one before it) is spent; a later one stays pending.
        if (h.state.graceDueAt !== null && h.now >= h.state.graceDueAt) h.state.graceDueAt = null
        // Judge by the activity before this call: an abort just now must not reopen the window.
        if (graceOpen(h.now, h.loadedActivityMs)) {
          h.armGrace(h.loadedActivityMs + GRACE_MS + 1000)
          return
        }
        if (h.loop.mission?.status === "running") {
          // Look again once a quiet mission would have been aborted.
          h.armGrace(h.loadedActivityMs + MISSION_ABORT_MS + 1000)
          return
        }
        await h.computer.close()
      },
    })
    if (outcome === "busy" && !message.retry) await env.scheduler.send({ kind: "grace", retry: true }, GRACE_RETRY_MS)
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
      if ((await h.loop.step()) === "again") h.requestRound()
    },
  })
  if (outcome !== "busy") return
  // A round already superseded would be ignored anyway: do not keep retrying it.
  const stored = await env.store.loadState<Partial<CloudState>>()
  if (message.roundId < (stored?.roundId ?? 0)) return
  const attempt = (message.attempt ?? 0) + 1
  await env.scheduler.send({ kind: "round", roundId: message.roundId, attempt }, backoffMs(attempt))
}

/**
 * The only place the cloud house changes. Under the lock: load (resetting a state this code
 * cannot read), build the loop, abort a quiet mission, apply the inbox, run the job, flush the
 * emitter (and so the conversation saves), save the state and its events in one fenced write,
 * then the screen and the work status. If the save does not commit, the drained inbox goes back.
 * `finally`: detach the browser (bounded), unlock, then drop the throwaway vault.
 * Queue messages go out after the unlock, so a round queued with no delay finds the house free.
 */
async function withHouse(env: CloudEnv, job: Job): Promise<Outcome> {
  const token = await env.store.lock(LOCK_TTL_MS)
  if (!token) return "busy"
  const clock = env.now ?? Date.now
  const outgoing: Array<{ message: StepMessage; delayMs: number }> = []
  let computer: Computer | null = null
  let vault: Vault | null = null
  let vaultDir: string | null = null
  let drained: unknown[] = []
  /** Indexes of drained user input already sent to the browser: never replayed. */
  const applied = new Set<number>()
  let requeued = false
  let committed = false
  const requeue = async () => {
    const rest = drained.filter((event, i) => !(applied.has(i) && isUserInput(event)))
    if (rest.length === 0) return
    await env.store.requeueInbox(rest)
    requeued = true
  }
  let outcome: Outcome = "skipped"
  try {
    const now = clock()
    const loaded = await env.store.loadState<Partial<CloudState>>()
    let state = { ...freshState(now), ...loaded } as CloudState
    if (job.admit && !job.admit(state)) return "skipped"
    const resetState = (): CloudState => ({
      ...freshState(now),
      // Keep ids increasing, so a round queued before the reset stays stale.
      roundId: typeof loaded?.roundId === "number" ? loaded.roundId : 0,
    })
    let reset = loaded !== null && loaded.v !== 1
    if (reset) state = resetState()

    const live = await env.makeComputer()
    computer = live
    vaultDir = mkdtempSync(join(tmpdir(), "opero-cloud-vault-"))
    // The vault is not in the cloud yet: an empty one per call, with a throwaway key.
    const liveVault = new Vault(join(vaultDir, "vault.json"), loadKey(randomBytes(32).toString("base64")))
    vault = liveVault
    const outbox: OutEvent[] = []
    const flags = { queueRound: false, roundDelayMs: 0, graceDelayMs: null as number | null }
    let current: HouseLoop | null = null

    const touchActivity = () => {
      state.lastActivityMs = clock()
      current?.touchActivity(state.lastActivityMs)
    }
    const requestRound = (delayMs = 0) => {
      flags.queueRound = true
      flags.roundDelayMs = delayMs
    }

    const assemble = () => {
      const saved = { conversation: state.conversation }
      const conversation = createConversationStore(state.conversation, async (snapshot) => {
        saved.conversation = snapshot
      })
      const status = createStatusBoard(state.status)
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
        computer: live,
        vault: liveVault,
        level: state.house.level,
        language: state.house.language,
        emit: houseEmit.emit,
        status,
        recentThread: () => conversation.recentThread(),
        schedule: (delayMs) => requestRound(delayMs ?? 0),
        now: clock,
        // No vault in the cloud yet: a missing detail is asked for in chat.
        credentialCards: false,
      })
      current = loop
      return { saved, status, houseEmit, loop }
    }

    // Any throw while building is transient (brain, store): it takes the normal throw path.
    let house = assemble()
    if (!reset) {
      try {
        house.loop.restore(state.loop)
      } catch {
        // Only a snapshot this code cannot restore is reset, so it does not poison every later call.
        reset = true
        state = resetState()
        house = assemble()
      }
    }
    if (reset) house.loop.restore(state.loop)
    const { saved, status, houseEmit, loop } = house
    if (reset) houseEmit.emit({ type: "message", role: "agent", text: RESET_MESSAGE })

    const held: Held = {
      loop,
      computer: live,
      state,
      now,
      loadedActivityMs: state.lastActivityMs,
      get roundRequested() {
        return flags.queueRound
      },
      requestRound,
      armGrace(dueAt) {
        // One pending check is enough: when it comes, it re-arms itself to the real deadline.
        if (state.graceDueAt !== null && state.graceDueAt > now) return
        state.graceDueAt = dueAt
        flags.graceDelayMs = Math.max(0, dueAt - now)
      },
    }

    loop.abortIfQuiet(now)

    if (job.inbox) {
      const reply = (event: unknown) => {
        outbox.push(event as OutEvent)
      }
      const ctx: InboundCtx = {
        loop,
        computer: live,
        vault: liveVault,
        get house() {
          return state.house
        },
        setHouse(next) {
          state.house = { level: next.level, language: next.language }
        },
        canThink: env.canThink ?? true,
        workStatus: status,
        reply,
        broadcast: reply,
        touchActivity,
        persist: () => undefined,
        cloud: true,
      }
      if (job.unclaimKick) await env.store.unclaim("kick-pending")
      drained = await env.store.drainInbox()
      for (const [index, event] of drained.entries()) {
        try {
          // Each call starts detached: the user's input needs the browser connected first.
          if (loop.driver === "user" && isUserInput(event)) {
            try {
              await live.wake()
            } catch (error) {
              logCloud({ level: "error", where: "house.wake", message: "wake failed", err: error })
              reply({ type: "message", role: "agent", text: errorText(error, "The computer did not wake.") })
              continue
            }
          }
          applied.add(index)
          await applyInbound(ctx, event)
        } catch (error) {
          const type = (event as { type?: unknown }).type
          logCloud({
            level: "error",
            where: "house.inbound",
            message: "apply failed",
            err: error,
            fields: typeof type === "string" ? { type } : undefined,
          })
          reply({ type: "message", role: "agent", text: errorText(error, "That message was not handled.") })
        }
      }
    }

    await job.body(held)
    if (job.graceAfter) held.armGrace(state.lastActivityMs + GRACE_MS + 1000)
    await houseEmit.flush()

    const shot = await live.screenshot().catch((err) => {
      logCloud({ level: "warn", where: "house.screenshot", message: "screenshot failed", err })
      return Buffer.alloc(0)
    })

    state.loop = loop.snapshot()
    state.status = status.get()
    state.conversation = capConversation(saved.conversation)
    if (flags.queueRound) {
      state.roundId += 1
      state.lastRoundQueuedAt = clock()
    }
    // The events go in with the state, atomically: the state names the last event it includes,
    // so a page's hello (thread + latest) never shows a line twice or misses one.
    if (!(await env.store.saveState(state, token, outbox))) {
      // Another call owns the house now; what this call drained is still to be done.
      await requeue().catch((err) => {
        logCloud({ level: "warn", where: "house.requeue", message: "requeue failed", err })
      })
      return "lost"
    }
    committed = true

    if (shot.length > 0) {
      const size = jpegSize(shot) ?? { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT }
      await env.store.saveScreen({ image: shot.toString("base64"), width: size.width, height: size.height })
    }
    // Polls read this small key instead of the whole state. Best effort.
    await env.store.set(WORK_STATUS_KEY, JSON.stringify(state.status)).catch((err) => {
      logCloud({ level: "warn", where: "store.set", message: "work status save failed", err })
    })
    if (flags.queueRound) {
      outgoing.push({ message: { kind: "round", roundId: state.roundId }, delayMs: flags.roundDelayMs })
    }
    if (flags.graceDelayMs !== null) outgoing.push({ message: { kind: "grace" }, delayMs: flags.graceDelayMs })
    outcome = "saved"
  } catch (error) {
    logCloud({ level: "error", where: "house.run", message: "house run failed", err: error })
    if (!committed)
      await requeue().catch((err) => {
        logCloud({ level: "warn", where: "house.requeue", message: "requeue failed", err })
      })
    throw error
  } finally {
    if (computer) await withTimeout(computer.detach(), DETACH_TIMEOUT_MS)
    await env.store.unlock(token)
    // Requeued lines need something to drain them. Best effort: recoverIfStale also catches them.
    if (requeued)
      await env.scheduler.send({ kind: "kick" }, BUSY_KICK_MS).catch((err) => {
        logCloud({ level: "warn", where: "house.scheduler", message: "kick send failed", err })
      })
    try {
      await vault?.whenIdle()
      if (vaultDir) rmSync(vaultDir, { recursive: true, force: true })
    } catch (err) {
      logCloud({ level: "warn", where: "house.vault", message: "cleanup failed", err })
      // A leftover temp dir is harmless.
    }
  }
  for (const { message, delayMs } of outgoing) await env.scheduler.send(message, delayMs)
  return outcome
}
