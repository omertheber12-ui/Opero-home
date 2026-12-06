import { describe, expect, it } from "vitest"
import { cloudSessionPort, playwrightCloudConnect } from "../src/cloud/computer.js"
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


describe("cloudSessionPort", () => {
  it("returns a context and no session the first time, so Stagehand can launch", async () => {
    const store = memoryStore(); const f = fakeApi()
    const port = cloudSessionPort({ store, api: f.api })
    const opened = await port.open()
    expect(f.calls).toEqual(["createContext"])
    expect(opened.sessionId).toBeNull()
    expect(opened.contextId).toBe("ctx1")
    expect(await store.get("bb:context")).toBe("ctx1")
    const stored = await port.store("s1")
    expect(await store.get("bb:session")).toBe("s1")
    expect(stored.liveView).toBe("https://live")
  })

  it("reattaches to a running stored session instead of creating one", async () => {
    const store = memoryStore(); const f = fakeApi()
    await store.set("bb:session", "s1"); await store.set("bb:context", "ctx1"); await store.set("bb:live", "https://live")
    const port = cloudSessionPort({ store, api: f.api })
    const opened = await port.open()
    expect(f.calls).toEqual(["retrieve:s1"])
    expect(opened.sessionId).toBe("s1")
    expect(opened.liveView).toBe("https://live")
  })

  it("hands back no session when the stored one is no longer running", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("COMPLETED")
    await store.set("bb:session", "old"); await store.set("bb:context", "ctx1")
    const port = cloudSessionPort({ store, api: f.api })
    const opened = await port.open()
    expect(f.calls).toEqual(["retrieve:old"])
    expect(opened.sessionId).toBeNull()
    expect(opened.contextId).toBe("ctx1")
  })

  it("hands back no session when retrieve fails", async () => {
    const store = memoryStore(); const f = fakeApi(); f.failRetrieve()
    await store.set("bb:session", "old"); await store.set("bb:context", "ctx1")
    const port = cloudSessionPort({ store, api: f.api, wait: async () => undefined })
    const opened = await port.open()
    expect(f.calls).toContain("retrieve:old")
    expect(opened.sessionId).toBeNull()
    expect(await store.get("bb:context")).toBe("ctx1")
  })

  it("waits for a PENDING session to become RUNNING and reattaches", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatuses(["PENDING", "PENDING", "RUNNING"])
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1"); await store.set("bb:live", "https://live")
    const waits: number[] = []
    const port = cloudSessionPort({ store, api: f.api, wait: async (ms) => { waits.push(ms) } })
    await port.open()
    expect(f.calls).toEqual(["retrieve:s0", "retrieve:s0", "retrieve:s0"])
    expect(waits).toEqual([500, 500])
    expect(await store.get("bb:session")).toBe("s0")
  })

  it("releases a session that stays PENDING, then replaces it", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("PENDING")
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1")
    const waits: number[] = []
    const port = cloudSessionPort({ store, api: f.api, wait: async (ms) => { waits.push(ms) } })
    await port.open()
    expect(f.calls).toEqual(["retrieve:s0", "retrieve:s0", "retrieve:s0", "retrieve:s0", "release:s0"])
    expect(waits).toEqual([500, 500, 500])
    const opened = await port.open()
    expect(opened.sessionId).toBeNull()
  })


  it("does not release an ended session before replacing it", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("COMPLETED")
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1")
    const port = cloudSessionPort({ store, api: f.api })
    await port.open()
    expect(f.calls).not.toContain("release:s0")
  })

})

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
})

