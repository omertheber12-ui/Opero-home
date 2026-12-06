import { afterEach, describe, expect, it, vi } from "vitest"
import { cloudSessionPort } from "../src/cloud/computer.js"
import { memoryStore } from "../src/cloud/store.js"
import { FakeComputer } from "../src/computer/computer.js"
import { openChrome } from "../src/computer/playwright-computer.js"
import { fakeSessionPort } from "./helpers/cloud-fakes.js"

function fakeApi() {
  const calls: string[] = []
  let status = "RUNNING"
  let statuses: string[] = []
  let retrieveFails = false
  let liveViewFails = false
  let releaseFails = false
  let connectUrl = "wss://again"
  return {
    calls,
    setStatus: (s: string) => { status = s },
    setStatuses: (list: string[]) => { statuses = [...list] },
    failRetrieve: () => { retrieveFails = true },
    failLiveView: () => { liveViewFails = true },
    failRelease: () => { releaseFails = true },
    setConnectUrl: (u: string) => { connectUrl = u },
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

function parseWarn(spy: ReturnType<typeof vi.spyOn>): Record<string, unknown>[] {
  return spy.mock.calls.map((call) => JSON.parse(String(call[0])))
}
const fakeBrowser = (url: string) => ({ url, contexts: () => [], isConnected: () => true, close: async () => undefined }) as never

describe("cloudSessionPort", () => {
  it("creates a session the first time and stores its id and the context id", async () => {
    const store = memoryStore(); const f = fakeApi()
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u) })
    const opened = await port.open()
    expect(f.calls).toEqual(["createContext", "createSession", "liveView:s1"])
    expect(await store.get("bb:session")).toBe("s1")
    expect(await store.get("bb:context")).toBe("ctx1")
    expect(opened.liveView).toBe("https://live")
  })

  it("reattaches to a running stored session instead of creating one", async () => {
    const store = memoryStore(); const f = fakeApi()
    await store.set("bb:session", "s1"); await store.set("bb:context", "ctx1"); await store.set("bb:live", "https://live")
    const urls: string[] = []
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => { urls.push(u); return fakeBrowser(u) } })
    const opened = await port.open()
    expect(f.calls).toEqual(["retrieve:s1"])
    expect(urls).toEqual(["wss://again"])
    expect(opened.liveView).toBe("https://live")
  })

  it("creates a new session when the stored one is no longer running", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("COMPLETED")
    await store.set("bb:session", "old"); await store.set("bb:context", "ctx1")
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u) })
    await port.open()
    expect(f.calls).toEqual(["retrieve:old", "createSession", "liveView:s1"])
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("creates a new session when retrieve fails", async () => {
    const store = memoryStore(); const f = fakeApi(); f.failRetrieve()
    await store.set("bb:session", "old"); await store.set("bb:context", "ctx1")
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u), wait: async () => undefined })
    await port.open()
    expect(f.calls).toContain("createSession")
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("waits for a PENDING session to become RUNNING and reattaches", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatuses(["PENDING", "PENDING", "RUNNING"])
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1"); await store.set("bb:live", "https://live")
    const waits: number[] = []
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u), wait: async (ms) => { waits.push(ms) } })
    await port.open()
    expect(f.calls).toEqual(["retrieve:s0", "retrieve:s0", "retrieve:s0"])
    expect(waits).toEqual([500, 500])
    expect(await store.get("bb:session")).toBe("s0")
  })

  it("releases a session that stays PENDING, then replaces it", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("PENDING")
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1")
    const waits: number[] = []
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u), wait: async (ms) => { waits.push(ms) } })
    await port.open()
    expect(f.calls).toEqual(["retrieve:s0", "retrieve:s0", "retrieve:s0", "retrieve:s0", "release:s0", "createSession", "liveView:s1"])
    expect(waits).toEqual([500, 500, 500])
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("releases a RUNNING session without a connect url before replacing it", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setConnectUrl("")
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1")
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u) })
    await port.open()
    expect(f.calls).toEqual(["retrieve:s0", "release:s0", "createSession", "liveView:s1"])
  })

  it("does not release an ended session before replacing it", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("COMPLETED")
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1")
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u) })
    await port.open()
    expect(f.calls).not.toContain("release:s0")
  })

})

