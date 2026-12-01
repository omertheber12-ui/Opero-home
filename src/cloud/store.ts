import { randomUUID } from "node:crypto"
import { Redis } from "@upstash/redis"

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
