import { afterAll, afterEach, describe, expect, it, vi } from "vitest"
import { Redis } from "@upstash/redis"
import { EVENT_KEEP, memoryStore, redisStore, type CloudStore } from "../src/cloud/store.js"

function suite(name: string, make: () => CloudStore) {
  describe(name, () => {
    it("state round-trips and starts null", async () => {
      const s = make()
      expect(await s.loadState()).toBeNull()
      const tok = (await s.lock(5000))!
      expect(await s.saveState({ v: 1, hello: "x" } as never, tok)).toBe(true)
      expect(await s.loadState()).toEqual({ v: 1, hello: "x" })
    })
    it("events get increasing seq and can be read after N", async () => {
      const s = make()
      await s.appendEvents([{ type: "a" }, { type: "b" }])
      await s.appendEvents([{ type: "c" }])
      const all = await s.eventsAfter(0)
      expect(all.events.map((e) => e.event.type)).toEqual(["a", "b", "c"])
      const later = await s.eventsAfter(all.events[1].seq)
      expect(later.events.map((e) => e.event.type)).toEqual(["c"])
      expect(later.latest).toBe(all.events[2].seq)
    })
    it("saveState appends its events with the state and records their seq", async () => {
      const s = make()
      expect(await s.loadStateWithSeq()).toBeNull()
      await s.appendEvents([{ type: "old" }])
      const tok = (await s.lock(5000))!
      expect(await s.saveState({ n: 1 }, tok, [{ type: "a" }, { type: "b" }])).toBe(true)
      const { events, latest } = await s.eventsAfter(0)
      expect(events.map((e) => e.event.type)).toEqual(["old", "a", "b"])
      expect(await s.loadStateWithSeq()).toEqual({ state: { n: 1 }, seq: latest })
      expect(await s.loadState()).toEqual({ n: 1 })
      // Without events, the seq is the log's latest.
      expect(await s.saveState({ n: 2 }, tok)).toBe(true)
      expect(await s.loadStateWithSeq()).toEqual({ state: { n: 2 }, seq: latest })
    })
    it("saveState with a stale token writes neither the state nor its events", async () => {
      const s = make()
      const tok = (await s.lock(5000))!
      await s.unlock(tok)
      expect(await s.saveState({ n: 1 }, tok, [{ type: "a" }])).toBe(false)
      expect(await s.loadState()).toBeNull()
      expect((await s.eventsAfter(0)).events).toEqual([])
    })
    it("inbox is FIFO and drains", async () => {
      const s = make()
      await s.pushInbox({ type: "mission", text: "1" })
      await s.pushInbox({ type: "steer", text: "2" })
      expect(await s.drainInbox()).toEqual([{ type: "mission", text: "1" }, { type: "steer", text: "2" }])
      expect(await s.drainInbox()).toEqual([])
    })
    it("lock is exclusive and released only by its owner", async () => {
      const s = make()
      const a = await s.lock(5000)
      expect(a).toBeTruthy()
      expect(await s.lock(5000)).toBeNull()
      await s.unlock("not-the-token")
      expect(await s.lock(5000)).toBeNull()
      await s.unlock(a!)
      expect(await s.lock(5000)).toBeTruthy()
    })
    it("requeueInbox puts events back at the front, in their order", async () => {
      const s = make()
      await s.pushInbox({ n: 1 })
      await s.pushInbox("two")
      const drained = await s.drainInbox()
      await s.pushInbox({ n: 3 })
      await s.requeueInbox(drained)
      await s.requeueInbox([])
      expect(await s.drainInbox()).toEqual([{ n: 1 }, "two", { n: 3 }])
    })
    it("claim succeeds once per name until it expires", async () => {
      const s = make()
      expect(await s.claim("a", 5000)).toBe(true)
      expect(await s.claim("a", 5000)).toBe(false)
      expect(await s.claim("b", 5000)).toBe(true)
      expect(await s.claim("short", 1)).toBe(true)
      await new Promise((resolve) => setTimeout(resolve, 20))
      expect(await s.claim("short", 5000)).toBe(true)
    })
    it("unclaim frees a claim at once", async () => {
      const s = make()
      expect(await s.claim("k", 60_000)).toBe(true)
      await s.unclaim("k")
      await s.unclaim("never-claimed")
      expect(await s.claim("k", 60_000)).toBe(true)
    })
    it("inboxLength counts waiting events", async () => {
      const s = make()
      expect(await s.inboxLength()).toBe(0)
      await s.pushInbox({ n: 1 })
      await s.pushInbox("two")
      expect(await s.inboxLength()).toBe(2)
      await s.drainInbox()
      expect(await s.inboxLength()).toBe(0)
    })
    it("inbox returns strings and objects as they went in", async () => {
      const s = make()
      await s.pushInbox("hi")
      await s.pushInbox({ a: 1 })
      expect(await s.drainInbox()).toEqual(["hi", { a: 1 }])
    })
    it("saveState with a stale token is refused and changes nothing", async () => {
      const s = make()
      const tok = (await s.lock(5000))!
      expect(await s.saveState({ n: 1 }, tok)).toBe(true)
      expect(await s.saveState({ n: 2 }, "stale")).toBe(false)
      expect(await s.loadState()).toEqual({ n: 1 })
    })
    it("an expired lock's token cannot save once someone else holds the lock", async () => {
      const s = make()
      const old = (await s.lock(20))!
      await new Promise((r) => setTimeout(r, 40))
      const fresh = (await s.lock(5000))!
      expect(fresh).toBeTruthy()
      expect(await s.saveState({ n: 1 }, old)).toBe(false)
      expect(await s.saveState({ n: 2 }, fresh)).toBe(true)
      expect(await s.loadState()).toEqual({ n: 2 })
    })
    it("string values stay strings", async () => {
      const s = make()
      for (const v of ["123", "true", ""]) {
        await s.set("key", v)
        expect(await s.get("key")).toBe(v)
      }
      expect(await s.get("missing")).toBeNull()
    })
    it("eventsAfter works with screens sharing the seq", async () => {
      const s = make()
      await s.appendEvents([{ type: "a" }])
      await s.saveScreen({ image: "A", width: 1, height: 1 })
      await s.appendEvents([{ type: "b" }])
      const all = await s.eventsAfter(0)
      expect(all.events.map((e) => e.event.type)).toEqual(["a", "b"])
      expect(all.latest).toBe(3)
      const later = await s.eventsAfter(all.events[0].seq)
      expect(later.events.map((e) => e.event.type)).toEqual(["b"])
      expect((await s.eventsAfter(all.latest)).events).toEqual([])
    })
    it("trims to the newest EVENT_KEEP events", async () => {
      const s = make()
      const n = EVENT_KEEP + 5
      await s.appendEvents(Array.from({ length: n }, (_, i) => ({ type: "e", i })))
      const all = await s.eventsAfter(0)
      expect(all.events).toHaveLength(EVENT_KEEP)
      expect(all.events[0].event.i).toBe(5)
      expect(all.events.at(-1)!.event.i).toBe(n - 1)
      expect(all.latest).toBe(n)
    })
    it("keeps the latest screen with its seq", async () => {
      const s = make()
      await s.saveScreen({ image: "AAA", width: 10, height: 20 })
      const first = await s.latestScreen()
      await s.saveScreen({ image: "BBB", width: 10, height: 20 })
      const second = await s.latestScreen()
      expect(second?.image).toBe("BBB")
      expect(second!.seq).toBeGreaterThan(first!.seq)
    })
  })
}

suite("memoryStore", () => memoryStore())

describe("memoryStore lock expiry", () => {
  it("the lock can be taken again after its TTL", async () => {
    const s = memoryStore()
    expect(await s.lock(20)).toBeTruthy()
    expect(await s.lock(20)).toBeNull()
    await new Promise((r) => setTimeout(r, 40))
    expect(await s.lock(20)).toBeTruthy()
  })
})

const liveUrl = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL
describe.skipIf(!liveUrl)("redisStore (live)", () => {
  const prefixes: string[] = []
  afterAll(async () => {
    const live = new Redis({
      url: liveUrl!,
      token: (process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN)!,
    })
    for (const p of prefixes) {
      const keys = await live.keys(`${p}:*`)
      if (keys.length) await live.del(...keys)
    }
  })
  suite("redisStore", () => {
    const prefix = `opero-test:${Date.now()}:${Math.random()}`
    prefixes.push(prefix)
    return redisStore({ prefix })
  })
})

describe("redisStore config", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("throws a clear error without credentials", () => {
    for (const key of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) {
      vi.stubEnv(key, undefined)
    }
    expect(() => redisStore()).toThrow(/UPSTASH_REDIS_REST_URL/)
  })
})

describe("memoryStore", () => {
  it("loadState returns a copy, so a caller cannot change the stored state", async () => {
    const s = memoryStore()
    const tok = (await s.lock(5000))!
    await s.saveState({ n: 1 }, tok)
    const loaded = (await s.loadState<{ n: number }>())!
    loaded.n = 2
    expect(await s.loadState()).toEqual({ n: 1 })
  })
})
