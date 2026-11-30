import { randomUUID } from "node:crypto"
import { Redis } from "@upstash/redis"

export type Screen = { image: string; width: number; height: number }
export type StoredEvent = { seq: number; event: { type: string; [k: string]: unknown } }

export type CloudStore = {
  loadState<T>(): Promise<T | null>
  saveState<T>(state: T): Promise<void>
  appendEvents(events: Array<{ type: string; [k: string]: unknown }>): Promise<void>
  eventsAfter(seq: number): Promise<{ events: StoredEvent[]; latest: number }>
  pushInbox(event: unknown): Promise<void>
  drainInbox(): Promise<unknown[]>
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
  let seq = 0
  let events: StoredEvent[] = []
  let inbox: unknown[] = []
  let lockToken: string | null = null
  let lockUntil = 0
  let screen: (Screen & { seq: number }) | null = null
  const kv = new Map<string, string>()
  return {
    async loadState<T>() { return (state as T) ?? null },
    async saveState(s) { state = structuredClone(s) },
    async appendEvents(list) {
      for (const event of list) events.push({ seq: ++seq, event: structuredClone(event) })
      events = events.slice(-EVENT_KEEP)
    },
    async eventsAfter(after) { return { events: events.filter((e) => e.seq > after), latest: seq } },
    async pushInbox(e) { inbox.push(structuredClone(e)) },
    async drainInbox() { const out = inbox; inbox = []; return out },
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
const DRAIN_LUA = `local items = redis.call("lrange", KEYS[1], 0, -1) redis.call("del", KEYS[1]) return items`

export function redisStore(opts: { prefix?: string; redis?: Redis } = {}): CloudStore {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN
  const redis = opts.redis ?? new Redis({ url: url!, token: token! })
  const p = opts.prefix ?? "opero"
  const k = (name: string) => `${p}:${name}`
  return {
    async loadState<T>() { return ((await redis.get<T>(k("state"))) ?? null) },
    async saveState(s) { await redis.set(k("state"), s) },
    async appendEvents(list) {
      if (list.length === 0) return
      const last = await redis.incrby(k("seq"), list.length)
      const first = last - list.length + 1
      const rows = list.map((event, i) => JSON.stringify({ seq: first + i, event }))
      await redis.rpush(k("events"), ...rows)
      await redis.ltrim(k("events"), -EVENT_KEEP, -1)
    },
    async eventsAfter(after) {
      const [rows, latest] = await Promise.all([
        redis.lrange<string | StoredEvent>(k("events"), 0, -1),
        redis.get<number>(k("seq")),
      ])
      const parsed = rows.map((r) => (typeof r === "string" ? (JSON.parse(r) as StoredEvent) : r))
      return { events: parsed.filter((e) => e.seq > after), latest: latest ?? 0 }
    },
    async pushInbox(e) { await redis.rpush(k("inbox"), JSON.stringify(e)) },
    async drainInbox() {
      const items = (await redis.eval(DRAIN_LUA, [k("inbox")], [])) as Array<string | unknown>
      return items.map((i) => (typeof i === "string" ? JSON.parse(i) : i))
    },
    async lock(ttlMs) {
      const t = randomUUID()
      const ok = await redis.set(k("lock"), t, { nx: true, px: ttlMs })
      return ok === "OK" ? t : null
    },
    async unlock(t) { await redis.eval(UNLOCK_LUA, [k("lock")], [t]) },
    async saveScreen(s) {
      const seq = await redis.incr(k("seq"))
      await redis.set(k("screen"), { ...s, seq })
    },
    async latestScreen() { return (await redis.get<Screen & { seq: number }>(k("screen"))) ?? null },
    async get(name) { return (await redis.get<string>(k(name))) ?? null },
    async set(name, v) { await redis.set(k(name), v) },
  }
}
