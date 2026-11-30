import { describe, expect, it } from "vitest"
import { memoryStore, redisStore, type CloudStore } from "../src/cloud/store.js"

function suite(name: string, make: () => CloudStore) {
  describe(name, () => {
    it("state round-trips and starts null", async () => {
      const s = make()
      expect(await s.loadState()).toBeNull()
      await s.saveState({ v: 1, hello: "x" } as never)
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

describe.skipIf(!process.env.UPSTASH_REDIS_REST_URL)("redisStore (live)", () => {
  suite("redisStore", () => redisStore({ prefix: `opero-test:${Date.now()}:${Math.random()}` }))
})
