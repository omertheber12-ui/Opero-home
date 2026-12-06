import { describe, expect, it } from "vitest"
import { playwrightCloudConnect } from "../src/cloud/computer.js"
import { memoryStore } from "../src/cloud/store.js"

function fakeApi() {
  const calls: string[] = []
  let status = "RUNNING"
  let statuses: string[] = []
  let retrieveFails = false
  let liveViewFails = false
  let releaseFails = false
  const connectUrl = "wss://again"
  return {
    calls,
    setStatus: (s: string) => { status = s },
    setStatuses: (list: string[]) => { statuses = [...list] },
    failRetrieve: () => { retrieveFails = true },
    failLiveView: () => { liveViewFails = true },
    failRelease: () => { releaseFails = true },
    api: {
      async createContext() { calls.push("createContext"); return { id: "ctx1" } },
      async createSession() { calls.push("createSession"); return { id: "s1", connectUrl: "wss://new" } },
      async retrieve(id: string) {
        calls.push(`retrieve:${id}`)
        if (retrieveFails) throw new Error("network down")
        return { id, status: statuses.shift() ?? status, connectUrl }
      },
      async liveView(id: string) {
        calls.push(`liveView:${id}`)
        if (liveViewFails) throw new Error("live view down")
        return "https://live"
      },
      async release(id: string) {
        calls.push(`release:${id}`)
        if (releaseFails) throw new Error("release down")
      },
    },
  }
}


describe("playwright cloud session", () => {
  it("creates a session when none is stored and returns its cdp url", async () => {
    const store = memoryStore()
    const f = fakeApi()
    const opened = await playwrightCloudConnect(store, f.api)
    expect(f.calls).toEqual(["createContext", "createSession", "liveView:s1"])
    expect(opened.connectUrl).toBe("wss://new")
    expect(opened.liveView).toBe("https://live")
    expect(await store.get("bb:session")).toBe("s1")
    await opened.release()
    expect(f.calls).toContain("release:s1")
    expect(await store.get("bb:session")).toBe("")
  })

  it("releases a running session when the exit country changes", async () => {
    const store = memoryStore()
    const f = fakeApi()
    const bodies: unknown[] = []
    const createSession = f.api.createSession
    f.api.createSession = async (body: unknown) => {
      bodies.push(body)
      return createSession()
    }
    await store.set("bb:session", "s1")
    await store.set("bb:context", "ctx1")
    await store.set("bb:exit", "")
    const opened = await playwrightCloudConnect(store, f.api, undefined, undefined, "IL")
    expect(f.calls).toContain("release:s1")
    expect(f.calls).toContain("createSession")
    expect(bodies[0]).toMatchObject({ proxies: [{ type: "browserbase", geolocation: { country: "IL" } }] })
    expect(bodies[0]).not.toHaveProperty("region")
    expect(opened.connectUrl).toBe("wss://new")
    expect(await store.get("bb:exit")).toBe("IL")
  })

  it("reattaches to a running session for its cdp url", async () => {
    const store = memoryStore()
    const f = fakeApi()
    await store.set("bb:session", "s1")
    await store.set("bb:context", "ctx1")
    await store.set("bb:live", "https://live")
    const opened = await playwrightCloudConnect(store, f.api)
    expect(f.calls).toEqual(["retrieve:s1"])
    expect(opened.connectUrl).toBe("wss://again")
    expect(opened.liveView).toBe("https://live")
  })

  it("creates a session when the stored one has ended", async () => {
    const store = memoryStore()
    const f = fakeApi()
    f.setStatus("COMPLETED")
    await store.set("bb:session", "old")
    await store.set("bb:context", "ctx1")
    const opened = await playwrightCloudConnect(store, f.api)
    expect(f.calls[0]).toBe("retrieve:old")
    expect(f.calls).toContain("createSession")
    expect(f.calls).not.toContain("release:old")
    expect(opened.connectUrl).toBe("wss://new")
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("creates a new session when retrieve fails", async () => {
    const store = memoryStore()
    const f = fakeApi()
    f.failRetrieve()
    await store.set("bb:session", "old")
    await store.set("bb:context", "ctx1")
    const opened = await playwrightCloudConnect(store, f.api)
    expect(f.calls).toContain("retrieve:old")
    expect(f.calls).toContain("release:old")
    expect(f.calls).toContain("createSession")
    expect(opened.connectUrl).toBe("wss://new")
    expect(await store.get("bb:session")).toBe("s1")
    expect(await store.get("bb:context")).toBe("ctx1")
  })

  it("reattaches a PENDING session once it is RUNNING and keeps the stored id", async () => {
    const store = memoryStore()
    const f = fakeApi()
    f.setStatuses(["PENDING", "PENDING", "RUNNING"])
    await store.set("bb:session", "s0")
    await store.set("bb:context", "ctx1")
    await store.set("bb:live", "https://live")
    const waits: number[] = []
    const opened = await playwrightCloudConnect(store, f.api, undefined, async (ms) => { waits.push(ms) })
    expect(f.calls).toEqual(["retrieve:s0", "retrieve:s0", "retrieve:s0"])
    expect(waits).toEqual([500, 500])
    expect(opened.connectUrl).toBe("wss://again")
    expect(opened.liveView).toBe("https://live")
    expect(await store.get("bb:session")).toBe("s0")
    expect(f.calls).not.toContain("createSession")
  })

  it("releases a session that stays PENDING, then creates a replacement", async () => {
    const store = memoryStore()
    const f = fakeApi()
    f.setStatus("PENDING")
    await store.set("bb:session", "s0")
    await store.set("bb:context", "ctx1")
    const waits: number[] = []
    const opened = await playwrightCloudConnect(store, f.api, undefined, async (ms) => { waits.push(ms) })
    expect(f.calls).toEqual(["retrieve:s0", "retrieve:s0", "retrieve:s0", "retrieve:s0", "release:s0", "createSession", "liveView:s1"])
    expect(waits).toEqual([500, 500, 500])
    expect(opened.connectUrl).toBe("wss://new")
    expect(await store.get("bb:session")).toBe("s1")
    expect(await store.get("bb:context")).toBe("ctx1")
  })

  it("keeps a newer session id when one is stored before the clear", async () => {
    const store = memoryStore()
    const f = fakeApi()
    await store.set("bb:session", "s-old")
    await store.set("bb:context", "ctx1")
    await store.set("bb:live", "https://live")
    const opened = await playwrightCloudConnect(store, {
      ...f.api,
      async release(id: string) {
        await f.api.release(id)
        await store.set("bb:session", "s-new")
      },
    })
    await opened.release()
    expect(f.calls).toEqual(["retrieve:s-old", "release:s-old"])
    expect(await store.get("bb:session")).toBe("s-new")
    expect(await store.get("bb:context")).toBe("ctx1")
  })
})

