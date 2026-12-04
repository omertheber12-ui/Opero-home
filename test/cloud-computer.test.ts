import { afterEach, describe, expect, it, vi } from "vitest"
import { CloudSession, StagehandComputer, type SessionSource } from "../src/computer.js"
import { memoryStore } from "../src/cloud/store.js"
import { BLANK_URL } from "../src/config.js"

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

/** A session source over stand-in browser handles. Counts opens, releases, stored releases and disconnects. */
function sessionSource() {
  let opens = 0
  let releases = 0
  let storedReleases = 0
  let disconnects = 0
  let connected = false
  const page = {
    async url() { return "https://example.com/" },
    async title() { return "Example" },
    async setViewportSize() { return undefined },
    async screenshot() { return new Uint8Array() },
    async evaluate() { return "" },
    async type() { return undefined },
    async keyPress() { return undefined },
    async click() { return undefined },
    async scroll() { return undefined },
  }
  const browser = {
    sessionId: "s",
    get connected() { return connected },
    closed: false,
    context: {
      async activePage() { return page },
      async pages() { return [page] },
      async newPage() { return page },
      async cookies() { return [] },
    },
    async close() { connected = false },
    async disconnect() { connected = false; disconnects += 1 },
  }
  const session: SessionSource = {
    async open() {
      opens += 1
      return {
        sessionId: `s${opens}`,
        liveView: "https://live",
        fresh: false,
        release: async () => { releases += 1 },
      }
    },
    async releaseStored() {
      storedReleases += 1
    },
  }
  return {
    session,
    connect: async () => {
      connected = true
      return browser
    },
    createStagehand: async () => ({
      async act() { return { data: { success: true, message: "" } } },
      async extract() { return { data: { extraction: "" } } },
      async observe() { return { data: [] } },
      async close() { return undefined },
    }),
    opens: () => opens,
    releases: () => releases,
    storedReleases: () => storedReleases,
    disconnects: () => disconnects,
  }
}

describe("CloudSession", () => {
  it("creates a session the first time and stores its id and the context id", async () => {
    const store = memoryStore(); const f = fakeApi()
    const session = new CloudSession({ store, api: f.api })
    const opened = await session.open()
    expect(f.calls).toEqual(["createContext", "createSession", "liveView:s1"])
    expect(await store.get("bb:session")).toBe("s1")
    expect(await store.get("bb:context")).toBe("ctx1")
    expect(opened.sessionId).toBe("s1")
    expect(opened.fresh).toBe(true)
    expect(opened.liveView).toBe("https://live")
  })

  it("reattaches to a running stored session instead of creating one", async () => {
    const store = memoryStore(); const f = fakeApi()
    await store.set("bb:session", "s1"); await store.set("bb:context", "ctx1"); await store.set("bb:live", "https://live")
    const session = new CloudSession({ store, api: f.api })
    const opened = await session.open()
    expect(f.calls).toEqual(["retrieve:s1"])
    expect(opened.sessionId).toBe("s1")
    expect(opened.fresh).toBe(false)
    expect(opened.liveView).toBe("https://live")
  })

  it("creates a new session when the stored one is no longer running", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("COMPLETED")
    await store.set("bb:session", "old"); await store.set("bb:context", "ctx1")
    const session = new CloudSession({ store, api: f.api })
    await session.open()
    expect(f.calls).toEqual(["retrieve:old", "createSession", "liveView:s1"])
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("creates a new session when retrieve fails", async () => {
    const store = memoryStore(); const f = fakeApi(); f.failRetrieve()
    await store.set("bb:session", "old"); await store.set("bb:context", "ctx1")
    const session = new CloudSession({ store, api: f.api, wait: async () => undefined })
    await session.open()
    expect(f.calls).toContain("createSession")
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("waits for a PENDING session to become RUNNING and reattaches", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatuses(["PENDING", "PENDING", "RUNNING"])
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1"); await store.set("bb:live", "https://live")
    const waits: number[] = []
    const session = new CloudSession({ store, api: f.api, wait: async (ms) => { waits.push(ms) } })
    await session.open()
    expect(f.calls).toEqual(["retrieve:s0", "retrieve:s0", "retrieve:s0"])
    expect(waits).toEqual([500, 500])
    expect(await store.get("bb:session")).toBe("s0")
  })

  it("releases a session that stays PENDING, then replaces it", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("PENDING")
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1")
    const waits: number[] = []
    const session = new CloudSession({ store, api: f.api, wait: async (ms) => { waits.push(ms) } })
    await session.open()
    expect(f.calls).toEqual(["retrieve:s0", "retrieve:s0", "retrieve:s0", "retrieve:s0", "release:s0", "createSession", "liveView:s1"])
    expect(waits).toEqual([500, 500, 500])
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("reattaches to a RUNNING session even when retrieve has no connect url", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setConnectUrl("")
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1"); await store.set("bb:live", "https://live")
    const session = new CloudSession({ store, api: f.api })
    const opened = await session.open()
    expect(f.calls).toEqual(["retrieve:s0"])
    expect(opened.sessionId).toBe("s0")
    expect(f.calls).not.toContain("release:s0")
  })

  it("does not release an ended session before replacing it", async () => {
    const store = memoryStore(); const f = fakeApi(); f.setStatus("COMPLETED")
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1")
    const session = new CloudSession({ store, api: f.api })
    await session.open()
    expect(f.calls).not.toContain("release:s0")
  })

  it("fetches and stores the live view on reattach when none is stored", async () => {
    const store = memoryStore(); const f = fakeApi()
    await store.set("bb:session", "s0"); await store.set("bb:context", "ctx1")
    const session = new CloudSession({ store, api: f.api })
    const opened = await session.open()
    expect(f.calls).toEqual(["retrieve:s0", "liveView:s0"])
    expect(opened.liveView).toBe("https://live")
    expect(await store.get("bb:live")).toBe("https://live")
  })

  it("an old release does not clear a newer stored session", async () => {
    const store = memoryStore(); const f = fakeApi()
    const session = new CloudSession({ store, api: f.api })
    const opened = await session.open()
    await store.set("bb:session", "s2"); await store.set("bb:live", "https://live2")
    await opened.release()
    expect(f.calls.at(-1)).toBe("release:s1")
    expect(await store.get("bb:session")).toBe("s2")
    expect(await store.get("bb:live")).toBe("https://live2")
  })

  it("release() releases and forgets the stored session", async () => {
    const store = memoryStore(); const f = fakeApi()
    const session = new CloudSession({ store, api: f.api })
    const opened = await session.open()
    await opened.release()
    expect(f.calls.at(-1)).toBe("release:s1")
    expect(await store.get("bb:session")).toBe("")
    expect(await store.get("bb:live")).toBe("")
  })
})

describe("CloudSession.releaseStored", () => {
  it("releases and forgets the stored session without connecting", async () => {
    const store = memoryStore(); const f = fakeApi()
    await store.set("bb:session", "s1"); await store.set("bb:live", "https://live")
    const session = new CloudSession({ store, api: f.api })
    await session.releaseStored()
    expect(f.calls).toEqual(["release:s1"])
    expect(await store.get("bb:session")).toBe("")
    expect(await store.get("bb:live")).toBe("")
  })

  it("does nothing when no session is stored", async () => {
    const store = memoryStore(); const f = fakeApi()
    const session = new CloudSession({ store, api: f.api })
    await session.releaseStored()
    expect(f.calls).toEqual([])
  })
})

describe("StagehandComputer with a session source", () => {
  it("detach drops the connection but keeps the session; the next wake reattaches", async () => {
    const f = sessionSource()
    const computer = new StagehandComputer({
      dataDir: "/tmp/opero-test-unused",
      apiKey: "test-key",
      session: f.session,
      connect: f.connect,
      createStagehand: f.createStagehand,
    })
    await computer.wake()
    expect(f.opens()).toBe(1)
    expect(await computer.url()).toBe("https://example.com/")
    await computer.detach()
    expect(f.disconnects()).toBe(1)
    expect(await computer.url()).toBe(BLANK_URL)
    await computer.wake()
    expect(f.opens()).toBe(2)
    expect(f.releases()).toBe(0)
  })

  it("close() releases the session", async () => {
    const f = sessionSource()
    const computer = new StagehandComputer({
      dataDir: "/tmp/opero-test-unused",
      apiKey: "test-key",
      session: f.session,
      connect: f.connect,
      createStagehand: f.createStagehand,
    })
    await computer.wake()
    await computer.close()
    expect(f.releases()).toBe(1)
    expect(f.storedReleases()).toBe(0)
  })

  it("close() without a wake releases the stored session and never opens one", async () => {
    const f = sessionSource()
    const computer = new StagehandComputer({
      dataDir: "/tmp/opero-test-unused",
      apiKey: "test-key",
      session: f.session,
      connect: f.connect,
      createStagehand: f.createStagehand,
    })
    await computer.close()
    expect(f.storedReleases()).toBe(1)
    expect(f.opens()).toBe(0)
  })

  it("close() after a detach releases the session it opened", async () => {
    const f = sessionSource()
    const computer = new StagehandComputer({
      dataDir: "/tmp/opero-test-unused",
      apiKey: "test-key",
      session: f.session,
      connect: f.connect,
      createStagehand: f.createStagehand,
    })
    await computer.wake()
    await computer.detach()
    await computer.close()
    expect(f.releases()).toBe(1)
    expect(f.storedReleases()).toBe(0)
  })
})

describe("CloudSession soft failure logs", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("logs retrieve failures and still creates a new session", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const store = memoryStore()
    const f = fakeApi()
    f.failRetrieve()
    await store.set("bb:session", "old")
    await store.set("bb:context", "ctx1")
    const session = new CloudSession({ store, api: f.api, wait: async () => undefined })
    await session.open()
    const lines = parseWarn(warn)
    expect(lines.some((l) => l.where === "computer.retrieve" && l.message === "retrieve failed")).toBe(true)
    expect(lines.every((l) => !JSON.stringify(l).includes("wss://"))).toBe(true)
    expect(await store.get("bb:session")).toBe("s1")
  })

  it("logs liveView failures without connect urls in the payload", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const store = memoryStore()
    const f = fakeApi()
    f.failLiveView()
    const session = new CloudSession({ store, api: f.api })
    const opened = await session.open()
    const lines = parseWarn(warn)
    expect(lines.some((l) => l.where === "computer.liveView" && l.message === "liveView failed")).toBe(true)
    expect(lines.every((l) => !JSON.stringify(l).includes("wss://"))).toBe(true)
    expect(opened.liveView).toBe("")
  })

  it("logs release failures from release()", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    const store = memoryStore()
    const f = fakeApi()
    f.failRelease()
    const session = new CloudSession({ store, api: f.api })
    const opened = await session.open()
    f.failRelease()
    await opened.release()
    const lines = parseWarn(warn)
    expect(lines.filter((l) => l.where === "computer.release" && l.message === "release failed").length).toBeGreaterThanOrEqual(1)
    expect(lines.every((l) => !JSON.stringify(l).includes("wss://"))).toBe(true)
  })
})
