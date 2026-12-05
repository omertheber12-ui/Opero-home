import { randomBytes, randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Redis } from "@upstash/redis"
import { send } from "@vercel/queue"
import { ActorAgent, PlannerAgent, type Executor, type Planner } from "./agents.js"
import { cloudComputer, type Computer } from "./computer.js"
import { jpegSize } from "./computer/jpeg-size.js"
import {
  DEFAULT_MODEL,
  MISSION_ABORT_MS,
  SAVED_LIST_CAP,
  VIEWPORT_HEIGHT,
  VIEWPORT_WIDTH,
  WORK_STATUS_POLL_MS,
} from "./config.js"
import {
  applyInbound,
  createHouseEmit,
  helloEvents,
  readSocketFrame,
  type HouseSettings,
  type InboundCtx,
} from "./house.js"
import { logCloud } from "./log/cloud-log.js"
import { GRACE_MS, graceOpen } from "./mission-rules.js"
import {
  createStatusBoard,
  emptyLoopSnapshot,
  MissionRunner,
  type LoopSnapshot,
  type WorkStatus,
} from "./mission-runner.js"
import { createConversationStore, type ConversationSnapshot } from "./stores.js"
import { loadKey, Vault } from "./vault.js"

export type Screen = { image: string; width: number; height: number }
export type StoredEvent = { seq: number; event: { type: string; [k: string]: unknown } }

type OutEvent = { type: string; [k: string]: unknown }

/**
 * appendEvents, saveScreen and saveState must be called by the lock holder.
 * The lock TTL must exceed the function maxDuration, or a slow round can lose
 * the lock to a second round. saveState is fenced: it writes only while the
 * given token still owns the lock, and returns false otherwise.
 */
export type CloudStore = {
  loadState<T>(): Promise<T | null>
  /** The state with the event seq it was saved at: every event up to `seq` is part of it. */
  loadStateWithSeq<T>(): Promise<{ state: T; seq: number } | null>
  /**
   * Fenced and atomic: appends `events` to the log and saves the state with the resulting seq,
   * or (when the token no longer owns the lock) writes neither.
   */
  saveState<T>(state: T, token: string, events?: OutEvent[]): Promise<boolean>
  appendEvents(events: OutEvent[]): Promise<void>
  eventsAfter(seq: number): Promise<{ events: StoredEvent[]; latest: number }>
  pushInbox(event: unknown): Promise<void>
  drainInbox(): Promise<unknown[]>
  /** Put drained events back at the front of the inbox, in their original order. Atomic. */
  requeueInbox(events: unknown[]): Promise<void>
  /** Take `name` for `ttlMs` (SET NX PX). True only for the caller that took it. */
  claim(name: string, ttlMs: number): Promise<boolean>
  /** Free `name` at once (DEL), whoever took it. */
  unclaim(name: string): Promise<void>
  /** How many events wait in the inbox (LLEN). */
  inboxLength(): Promise<number>
  lock(ttlMs: number): Promise<string | null>
  unlock(token: string): Promise<void>
  saveScreen(screen: Screen): Promise<void>
  latestScreen(): Promise<(Screen & { seq: number }) | null>
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
}

export const EVENT_KEEP = 500

export function memoryStore(): CloudStore {
  let state: unknown = null
  let stateSeq = 0
  let seq = 0
  let events: StoredEvent[] = []
  let inbox: unknown[] = []
  let lockToken: string | null = null
  let lockUntil = 0
  let screen: (Screen & { seq: number }) | null = null
  const kv = new Map<string, string>()
  const claims = new Map<string, number>()
  const append = (list: OutEvent[]) => {
    for (const event of list) events.push({ seq: ++seq, event: structuredClone(event) })
    events = events.slice(-EVENT_KEEP)
  }
  return {
    async loadState<T>() { return state === null ? null : (structuredClone(state) as T) },
    async loadStateWithSeq<T>() {
      return state === null ? null : { state: structuredClone(state) as T, seq: stateSeq }
    },
    async saveState(s, token, list = []) {
      if (!lockToken || token !== lockToken || Date.now() >= lockUntil) return false
      append(list)
      state = structuredClone(s)
      stateSeq = seq
      return true
    },
    async appendEvents(list) { append(list) },
    async eventsAfter(after) { return { events: events.filter((e) => e.seq > after), latest: seq } },
    async pushInbox(e) { inbox.push(structuredClone(e)) },
    async drainInbox() { const out = inbox; inbox = []; return out },
    async requeueInbox(list) { inbox = [...list.map((e) => structuredClone(e)), ...inbox] },
    async claim(name, ttlMs) {
      if ((claims.get(name) ?? 0) > Date.now()) return false
      claims.set(name, Date.now() + ttlMs)
      return true
    },
    async unclaim(name) { claims.delete(name) },
    async inboxLength() { return inbox.length },
    async lock(ttlMs) {
      if (lockToken && Date.now() < lockUntil) return null
      lockToken = randomUUID(); lockUntil = Date.now() + ttlMs; return lockToken
    },
    async unlock(token) { if (token === lockToken) { lockToken = null; lockUntil = 0 } },
    async saveScreen(s) { screen = { ...s, seq: ++seq } },
    async latestScreen() { return screen },
    async get(k) { return kv.get(k) ?? null },
    async set(k, v) { kv.set(k, v) },
  }
}

const UNLOCK_LUA = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`
// KEYS: inbox. ARGV: events in order, as JSON. LPUSH in reverse keeps their order at the front.
const REQUEUE_LUA = `for i = #ARGV, 1, -1 do redis.call("lpush", KEYS[1], ARGV[i]) end return #ARGV`
const DRAIN_LUA = `local items = redis.call("lrange", KEYS[1], 0, -1) redis.call("del", KEYS[1]) return items`
// KEYS: lock, state, seq, events. ARGV: token, state JSON, then one JSON string per event.
// Only for the lock owner, and atomic: append the events, then store {"seq":N,"state":...}
// so the state names the last event it includes.
const SAVE_STATE_LUA = `
if redis.call("get", KEYS[1]) ~= ARGV[1] then return 0 end
local n = #ARGV - 2
local last = redis.call("incrby", KEYS[3], n)
for i = 1, n do
  local seq = last - n + i
  redis.call("zadd", KEYS[4], seq, '{"seq":' .. seq .. ',"event":' .. ARGV[i + 2] .. '}')
end
if n > 0 then redis.call("zremrangebyrank", KEYS[4], 0, -(${EVENT_KEEP} + 1)) end
redis.call("set", KEYS[2], '{"seq":' .. last .. ',"state":' .. ARGV[2] .. '}')
return 1`
// KEYS: seq, events. ARGV: one JSON string per event. Atomic: seq, add, trim.
const APPEND_LUA = `
local n = #ARGV
local last = redis.call("incrby", KEYS[1], n)
for i = 1, n do
  local seq = last - n + i
  redis.call("zadd", KEYS[2], seq, '{"seq":' .. seq .. ',"event":' .. ARGV[i] .. '}')
end
redis.call("zremrangebyrank", KEYS[2], 0, -(${EVENT_KEEP} + 1))
return last`
// KEYS: seq, screen. ARGV: screen JSON. Stores {"seq":N,"screen":...}.
const SCREEN_LUA = `
local seq = redis.call("incr", KEYS[1])
redis.call("set", KEYS[2], '{"seq":' .. seq .. ',"screen":' .. ARGV[1] .. '}')
return seq`
// KEYS: seq, events. ARGV: after. Returns {latest, member...}. Idle path exits early.
const EVENTS_LUA = `
local latest = tonumber(redis.call("get", KEYS[1]) or "0") or 0
local after = tonumber(ARGV[1])
if after >= latest then return {latest} end
local out = redis.call("zrangebyscore", KEYS[2], "(" .. ARGV[1], "+inf")
table.insert(out, 1, latest)
return out`

export function redisStore(opts: { prefix?: string; redis?: Redis } = {}): CloudStore {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  if (!opts.redis && (!url || !token)) {
    throw new Error(
      "redisStore: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL and KV_REST_API_TOKEN)",
    )
  }
  const redis = opts.redis ?? new Redis({ url: url!, token: token! })
  const p = opts.prefix ?? "opero"
  const k = (name: string) => `${p}:${name}`
  // @upstash/redis auto-parses JSON in command results, including eval results,
  // so a row may arrive already parsed or still as a string. Accept both.
  const row = <T>(r: unknown): T => (typeof r === "string" ? (JSON.parse(r) as T) : (r as T))
  async function loadWithSeq<T>(): Promise<{ state: T; seq: number } | null> {
    const r = await redis.get<unknown>(k("state"))
    if (r == null) return null
    const stored = row<{ seq?: unknown; state?: unknown }>(r)
    return { state: stored.state as T, seq: Number(stored.seq) || 0 }
  }
  return {
    async loadState<T>() { return (await loadWithSeq<T>())?.state ?? null },
    loadStateWithSeq: loadWithSeq,
    async saveState(s, t, list = []) {
      const r = await redis.eval(
        SAVE_STATE_LUA,
        [k("lock"), k("state"), k("seq"), k("events")],
        [t, JSON.stringify(s), ...list.map((e) => JSON.stringify(e))],
      )
      return Number(r) === 1
    },
    async appendEvents(list) {
      if (list.length === 0) return
      await redis.eval(APPEND_LUA, [k("seq"), k("events")], list.map((e) => JSON.stringify(e)))
    },
    async eventsAfter(after) {
      const r = (await redis.eval(EVENTS_LUA, [k("seq"), k("events")], [String(after)])) as unknown[]
      const [latest, ...members] = r
      return { events: members.map((m) => row<StoredEvent>(m)), latest: Number(latest) }
    },
    async pushInbox(e) { await redis.rpush(k("inbox"), JSON.stringify(e)) },
    async drainInbox() {
      // Results are already auto-parsed by the client; do not parse again.
      return (await redis.eval(DRAIN_LUA, [k("inbox")], [])) as unknown[]
    },
    async requeueInbox(list) {
      if (list.length === 0) return
      await redis.eval(REQUEUE_LUA, [k("inbox")], list.map((e) => JSON.stringify(e)))
    },
    async claim(name, ttlMs) {
      const ok = await redis.set(k(`claim:${name}`), "1", { nx: true, px: ttlMs })
      return ok === "OK"
    },
    async unclaim(name) { await redis.del(k(`claim:${name}`)) },
    async inboxLength() { return Number(await redis.llen(k("inbox"))) },
    async lock(ttlMs) {
      const t = randomUUID()
      const ok = await redis.set(k("lock"), t, { nx: true, px: ttlMs })
      return ok === "OK" ? t : null
    },
    async unlock(t) { await redis.eval(UNLOCK_LUA, [k("lock")], [t]) },
    async saveScreen(s) {
      await redis.eval(SCREEN_LUA, [k("seq"), k("screen")], [JSON.stringify(s)])
    },
    async latestScreen() {
      const r = await redis.get<{ seq: number; screen: Screen }>(k("screen"))
      return r ? { ...r.screen, seq: r.seq } : null
    },
    // Plain strings: stored JSON-encoded, and returned as strings even if the
    // client auto-parses ("123", "true", "" must stay strings).
    async get(name) {
      const r = await redis.get<unknown>(k(name))
      return r == null ? null : typeof r === "string" ? r : JSON.stringify(r)
    },
    async set(name, v) { await redis.set(k(name), JSON.stringify(v)) },
  }
}

/**
 * - `round`: run one mission round. Only the round whose `roundId` is the house's current one runs.
 * - `kick`: process the inbox (sent when a kick found the house busy, or to recover a lost round).
 * - `grace`: close the browser if the house has been quiet for the grace period.
 * `attempt` counts busy retries (for backoff); `retry` marks a grace check's one busy retry.
 */
export type StepMessage =
  | { kind: "round"; roundId: number; attempt?: number }
  | { kind: "kick"; attempt?: number }
  | { kind: "grace"; retry?: boolean }

export type Scheduler = { send(message: StepMessage, delayMs: number): Promise<void> }

export const STEP_TOPIC = "opero-step"

export function vercelScheduler(): Scheduler {
  return {
    async send(message, delayMs) {
      await send(STEP_TOPIC, message, { delaySeconds: Math.ceil(delayMs / 1000) })
    },
  }
}

export function memoryScheduler(): Scheduler & { sent: Array<StepMessage & { delayMs: number }> } {
  const sent: Array<StepMessage & { delayMs: number }> = []
  return {
    sent,
    async send(message, delayMs) {
      sent.push({ ...message, delayMs })
    },
  }
}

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

type Held = {
  loop: MissionRunner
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
    let current: MissionRunner | null = null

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
      const loop = new MissionRunner({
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

export type HttpEnv = CloudEnv

/** Largest body `POST /api/send` takes, in bytes. */
export const MAX_BODY = 64 * 1024

/**
 * The page-to-house message types of `frontend/socket-contract.json` (pageToHouse plus
 * houseInboundAliases). Kept here because the house build cannot import from `frontend/`;
 * test/cloud-api.test.ts checks it against the contract.
 */
export const PAGE_TO_HOUSE_TYPES: ReadonlySet<string> = new Set([
  "mission",
  "steer",
  "answer",
  "edit_end",
  "level",
  "language",
  "driver",
  "vault_list",
  "vault_save",
  "vault_remove",
  "vault_upsert",
  "vault_delete",
  "vault_reveal",
  "credential_save",
  "credential_skip",
  "click",
  "scroll",
  "press",
  "type",
  "work_status",
])

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  })

export async function handleSend(env: HttpEnv, request: Request): Promise<Response> {
  const declared = Number(request.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > MAX_BODY) return json(413, { error: "too large" })
  const raw = await request.text()
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY) return json(413, { error: "too large" })
  const event = readSocketFrame(raw)
  if (!event || !PAGE_TO_HOUSE_TYPES.has(event.type as string)) return json(400, { error: "bad message" })
  // The page polls this every second during a mission. The answer rides on every events
  // response (`workStatus`), so it never takes the lock from a round or fills the log.
  if (event.type === "work_status") return json(202, { ok: true })
  await env.store.pushInbox(inboxLine(event))
  try {
    await kick(env)
  } catch (err) {
    logCloud({ level: "error", where: "http.kick", message: "kick failed", err })
    // The line is already in the inbox: recoverIfStale (run on every poll) kicks it later.
  }
  return json(202, { ok: true })
}

/**
 * A route that builds its env on the first request and keeps it. If the env cannot be built
 * (missing Redis env vars, say), it answers 503 without the reason. A later request tries again.
 */
export function lazyRoute(
  make: () => HttpEnv,
  handler: (env: HttpEnv, request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  let env: HttpEnv | undefined
  const getEnv = () => (env ??= make())
  return async (request) => {
    let current: HttpEnv
    try {
      current = getEnv()
    } catch (err) {
      logCloud({ level: "error", where: "http.env", message: "env build failed", err })
      return json(503, { error: "not configured" })
    }
    return handler(current, request)
  }
}

/** The cloud house answers these from the type alone: their secrets never reach Redis. */
const TYPE_ONLY = new Set(["vault_save", "vault_upsert", "vault_reveal", "credential_save", "credential_skip"])

function inboxLine(event: Record<string, unknown>): Record<string, unknown> {
  if (TYPE_ONLY.has(event.type as string)) return { type: event.type }
  return event
}

async function readWorkStatus(env: HttpEnv): Promise<unknown> {
  const raw = await env.store.get(WORK_STATUS_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) ?? null
  } catch (err) {
    logCloud({ level: "error", where: "http.workStatus", message: "work status parse failed", err })
    return null
  }
}

/** The only query params read: `after` (a seq, bad values read as 0) and `hello` (exactly "1"). */
function readQuery(request: Request): { after: number; hello: boolean } {
  const params = new URL(request.url).searchParams
  const raw = Number(params.get("after") ?? "0")
  return {
    after: Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0,
    hello: params.get("hello") === "1",
  }
}

export async function handleEvents(env: HttpEnv, request: Request): Promise<Response> {
  // Must finish before the response (Vercel freezes the function after it); never fails the poll.
  try {
    await recoverIfStale(env)
  } catch (err) {
    logCloud({ level: "error", where: "http.recover", message: "recover failed", err })
    // Best effort: the next poll tries again.
  }
  const { after, hello: wantsHello } = readQuery(request)
  // Same value as the `status` of the house's work_status reply. The page delivers it as one.
  const workStatus = await readWorkStatus(env)
  // Hello only when asked: a page on an empty log keeps polling after=0 and must get seq 1.
  if (wantsHello) return hello(env, workStatus)
  const { events, latest } = await env.store.eventsAfter(after)
  const body: Record<string, unknown> = { events, latest, workStatus }
  if (latest > after) {
    const screen = await env.store.latestScreen()
    if (screen && screen.seq > after) body.screen = screenEvent(screen)
  }
  return json(200, body)
}

function screenEvent(screen: { image: string; width: number; height: number }) {
  return { type: "screen", image: screen.image, width: screen.width, height: screen.height }
}

/**
 * The connect bundle. `latest` is the event seq the saved state was written at, so the thread
 * carries exactly the lines up to it: the next poll (after=latest) shows each later line once.
 */
async function hello(env: HttpEnv, workStatus: unknown): Promise<Response> {
  const saved = await env.store.loadStateWithSeq<Partial<CloudState>>()
  const state = saved?.state ?? null
  const latest = saved ? saved.seq : (await env.store.eventsAfter(0)).latest
  const body: Record<string, unknown> = {
    events: [],
    latest,
    workStatus,
    hello: helloEvents({
      level: state?.house?.level ?? 2,
      language: state?.house?.language ?? "en",
      workStatusPollMs: WORK_STATUS_POLL_MS,
      ready: env.canThink ?? true,
      // The cloud always runs the live model.
      mode: "live",
      vaultItems: [],
      messages: (state?.conversation?.messages ?? []).map((m) => ({ role: m.role, text: m.text })),
      mission: state?.loop?.mission ?? null,
      lastMission: state?.conversation?.missions?.at(-1) ?? null,
      // The cloud loop shows no sign-in card.
      pendingCredential: null,
    }),
  }
  // A newer screen (saved after the state) comes with the next poll instead.
  const screen = await env.store.latestScreen()
  if (screen && screen.seq <= latest) body.screen = screenEvent(screen)
  return json(200, body)
}

/** The production env, built once per cold start. Keys come from Vercel project env vars. */
export function productionEnv(): HttpEnv {
  const store = redisStore()
  return {
    store,
    scheduler: vercelScheduler(),
    makeComputer: () => cloudComputer(store),
    brain: () => ({
      planner: new PlannerAgent(process.env.OPERO_PLANNER_MODEL ?? DEFAULT_MODEL),
      executor: new ActorAgent(process.env.OPERO_ACTOR_MODEL ?? DEFAULT_MODEL),
    }),
    // Vercel always supplies XAI_API_KEY. A missing key fails at the model call, not a soft gate.
  }
}
