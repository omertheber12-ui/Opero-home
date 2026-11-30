import { describe, expect, it } from "vitest"
import type { Browser, BrowserContext, Page } from "playwright-core"
import { cloudSessionPort } from "../src/cloud/computer.js"
import { memoryStore } from "../src/cloud/store.js"
import { FakeComputer } from "../src/computer/computer.js"
import { openChrome, type SessionPort } from "../src/computer/playwright-computer.js"

function fakeApi() {
  const calls: string[] = []
  let status = "RUNNING"
  return {
    calls,
    setStatus: (s: string) => { status = s },
    api: {
      async createContext() { calls.push("createContext"); return { id: "ctx1" } },
      async createSession() { calls.push("createSession"); return { id: "s1", connectUrl: "wss://new" } },
      async retrieve(id: string) { calls.push(`retrieve:${id}`); return { id, status, connectUrl: "wss://again" } },
      async liveView() { return "https://live" },
      async release(id: string) { calls.push(`release:${id}`) },
    },
  }
}
const fakeBrowser = (url: string) => ({ url, contexts: () => [], isConnected: () => true, close: async () => undefined }) as never

describe("cloudSessionPort", () => {
  it("creates a session the first time and stores its id and the context id", async () => {
    const store = memoryStore(); const f = fakeApi()
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u) })
    const opened = await port.open()
    expect(f.calls).toEqual(["createContext", "createSession"])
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
    expect(f.calls).toEqual(["retrieve:old", "createSession"])
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("release() releases and forgets the stored session", async () => {
    const store = memoryStore(); const f = fakeApi()
    const port = cloudSessionPort({ store, api: f.api, connect: async (u) => fakeBrowser(u) })
    const opened = await port.open()
    await opened.release()
    expect(f.calls.at(-1)).toBe("release:s1")
    expect(await store.get("bb:session")).toBe("")
    expect(await store.get("bb:live")).toBe("")
  })
})

function fakeSessionPort() {
  let opens = 0
  let releases = 0
  let closes = 0
  const port: SessionPort = {
    async open() {
      opens += 1
      const page = {
        isClosed: () => false,
        async setViewportSize() { return undefined },
        url: () => "https://example.com/",
      } as unknown as Page
      const context = { pages: () => [page], async newPage() { return page } } as unknown as BrowserContext
      let connected = true
      const browser = {
        isConnected: () => connected,
        async close() { connected = false; closes += 1 },
        contexts: () => [context],
        async newContext() { return context },
      } as unknown as Browser
      return { browser, liveView: "https://live", release: async () => { releases += 1 } }
    },
  }
  return { port, opens: () => opens, releases: () => releases, closes: () => closes }
}

describe("openChrome with a session port", () => {
  it("detach drops the connection but keeps the session; the next wake reattaches", async () => {
    const f = fakeSessionPort()
    const computer = await openChrome("/tmp/opero-test-unused", { session: f.port })
    await computer.wake()
    expect(f.opens()).toBe(1)
    expect(await computer.url()).toBe("https://example.com/")
    await computer.detach()
    expect(f.closes()).toBe(1)
    expect(await computer.url()).not.toBe("https://example.com/")
    await computer.wake()
    expect(f.opens()).toBe(2)
    expect(f.releases()).toBe(0)
  })

  it("close() releases the session", async () => {
    const f = fakeSessionPort()
    const computer = await openChrome("/tmp/opero-test-unused", { session: f.port })
    await computer.wake()
    await computer.close()
    expect(f.releases()).toBe(1)
  })
})

describe("FakeComputer.detach", () => {
  it("records detach", async () => {
    const computer = new FakeComputer("/tmp/x")
    await computer.detach()
    expect(computer.calls).toEqual(["detach"])
  })
})
