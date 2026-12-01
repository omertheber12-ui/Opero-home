import { describe, expect, it } from "vitest"
import { createHttpConnection } from "../http-connection.mjs"

type Reply = { status: number; body?: unknown; raw?: string } | { gate: Promise<Reply> } | Error
const CODE = "c".repeat(32)

// Lets queued fetches and their .json() settle.
const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)) }

function harness(replies: Reply[], { hidden = false, code = CODE, onOpen }: { hidden?: boolean; code?: string; onOpen?: () => void } = {}) {
  const calls: Array<{ url: string; init: RequestInit }> = []
  const timers: Array<{ fn: () => unknown; ms: number; id: number; cleared?: boolean }> = []
  const opened: string[] = []
  const closed: number[] = []
  const got: unknown[] = []
  const state = { hidden, now: 0 }
  const noHouse: string[] = []
  const conn = createHttpConnection({
    base: "/api",
    getCode: () => code,
    fetchImpl: async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      let r = replies.shift() ?? { status: 200, body: { events: [], latest: 0 } }
      if ("gate" in r) r = await r.gate
      if (r instanceof Error) throw r
      if ("gate" in r) throw new Error("nested gate")
      return new Response(r.raw ?? JSON.stringify(r.body ?? {}), { status: r.status })
    },
    setTimeout: (fn: () => unknown, ms: number) => { const id = timers.length + 1; timers.push({ fn, ms, id }); return id },
    clearTimeout: (id: number) => { const t = timers.find((x) => x.id === id); if (t) t.cleared = true },
    random: () => 0.5,
    isHidden: () => state.hidden,
    now: () => state.now,
    onOpen: () => { opened.push("open"); onOpen?.() },
    onNoHouse: () => noHouse.push("nohouse"),
    onClose: (e: { code: number }) => closed.push(e.code),
    // Same shape as a WebSocket MessageEvent: the page reads event.data.
    onMessage: (e: { data: string }) => got.push(JSON.parse(e.data)),
  })
  const live = () => timers.filter((t) => !t.cleared)
  const fire = async () => { const t = live().at(-1)!; t.cleared = true; await t.fn(); await flush() }
  return { conn, calls, timers, live, fire, opened, closed, got, state, noHouse }
}

describe("createHttpConnection", () => {
  it("first poll asks after=0, delivers hello and screen, and opens", async () => {
    const h = harness([{ status: 200, body: {
      hello: [{ type: "settings" }, { type: "thread", messages: [] }],
      events: [{ seq: 3, event: { type: "message", role: "agent", text: "old" } }],
      latest: 4,
      screen: { type: "screen", image: "x", width: 1, height: 1 },
    } }])
    await h.conn.connect()
    expect(h.calls[0].url).toBe("/api/events?after=0&hello=1")
    // The log is not replayed on top of the hello snapshot (the socket sends only hello on connect).
    expect(h.got).toEqual([{ type: "settings" }, { type: "thread", messages: [] }, { type: "screen", image: "x", width: 1, height: 1 }])
    expect(h.opened).toEqual(["open"])
    expect(h.conn.isOpen()).toBe(true)
  })

  it("next poll asks after the latest seq and delivers events then the screen", async () => {
    const h = harness([
      { status: 200, body: { hello: [], events: [], latest: 5 } },
      { status: 200, body: { events: [{ seq: 6, event: { type: "plan" } }], latest: 7, screen: { type: "screen", image: "x", width: 1, height: 1 } } },
    ])
    await h.conn.connect()
    await h.fire()
    expect(h.calls[1].url).toBe("/api/events?after=5")
    expect(h.got).toEqual([{ type: "plan" }, { type: "screen", image: "x", width: 1, height: 1 }])
    expect(h.opened).toEqual(["open"])
  })

  it("sends the code only in the Authorization header and never caches", async () => {
    const h = harness([])
    await h.conn.connect()
    const init = h.calls[0].init
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${CODE}`)
    expect(init.cache).toBe("no-store")
    expect(h.calls[0].url).not.toContain(CODE)
  })

  it("sends no Authorization header without a code", async () => {
    const h = harness([], { code: "" })
    await h.conn.connect()
    expect((h.calls[0].init.headers as Record<string, string>).authorization).toBeUndefined()
  })

  it("401 reports close 4401 and stops polling until unblocked", async () => {
    const h = harness([{ status: 401 }])
    await h.conn.connect()
    expect(h.closed).toEqual([4401])
    expect(h.live()).toHaveLength(0)
    h.conn.reconnectNow()
    await flush()
    expect(h.calls).toHaveLength(1)
    h.conn.unblock()
    await h.conn.connect()
    expect(h.calls).toHaveLength(2)
    expect(h.opened).toEqual(["open"])
  })

  it("503 closes (not 4401) and retries with back-off", async () => {
    const h = harness([{ status: 503, body: { error: "not configured" } }, { status: 503 }])
    await h.conn.connect()
    expect(h.closed).toEqual([1013])
    expect(h.live()[0].ms).toBe(1000)
    await h.fire()
    expect(h.closed).toEqual([1013, 1013])
    expect(h.live()[0].ms).toBe(2000)
  })

  it("network failure closes 1006 and retries with back-off, then reopens", async () => {
    const h = harness([new TypeError("offline")])
    await h.conn.connect()
    expect(h.closed).toEqual([1006])
    expect(h.opened).toEqual([])
    expect(h.live()[0].ms).toBeGreaterThanOrEqual(800)
    await h.fire()
    expect(h.opened).toEqual(["open"])
  })

  it("a failure after opening closes once and the reconnect asks for hello again", async () => {
    const h = harness([
      { status: 200, body: { hello: [], events: [], latest: 9 } },
      new TypeError("offline"),
      { status: 200, body: { hello: [{ type: "thread", messages: [] }], events: [], latest: 9 } },
    ])
    await h.conn.connect()
    await h.fire()
    expect(h.closed).toEqual([1006])
    expect(h.conn.isOpen()).toBe(false)
    await h.fire()
    // The socket gets hello on every reconnect; so does this.
    expect(h.calls[2].url).toBe("/api/events?after=0&hello=1")
    expect(h.got).toEqual([{ type: "thread", messages: [] }])
    expect(h.opened).toEqual(["open", "open"])
  })

  it("starts again from after=0 when the house was reset", async () => {
    const h = harness([
      { status: 200, body: { hello: [], events: [], latest: 20 } },
      { status: 200, body: { events: [], latest: 2 } },
      { status: 200, body: { hello: [{ type: "settings" }], events: [], latest: 2 } },
    ])
    await h.conn.connect()
    await h.fire()
    expect(h.calls[2].url).toBe("/api/events?after=0&hello=1")
    expect(h.got).toEqual([{ type: "settings" }])
    await h.fire()
    expect(h.calls[3].url).toBe("/api/events?after=2")
  })

  it("polls fast while busy and backs off when idle", async () => {
    const h = harness([
      { status: 200, body: { hello: [], events: [], latest: 1 } },
      { status: 200, body: { events: [{ seq: 2, event: { type: "plan" } }], latest: 2 } },
      { status: 200, body: { events: [], latest: 2 } },
      { status: 200, body: { events: [], latest: 2 } },
      { status: 200, body: { events: [], latest: 2 } },
    ])
    await h.conn.connect()
    const waits = [h.live()[0].ms]
    for (let i = 0; i < 4; i++) { await h.fire(); waits.push(h.live()[0].ms) }
    expect(waits[1]).toBeLessThanOrEqual(1500)
    expect(waits[4]).toBeGreaterThan(waits[2])
    expect(Math.max(...waits)).toBeLessThanOrEqual(5000)
  })

  it("polls slowly while the tab is hidden, and right away when it comes back", async () => {
    const h = harness([{ status: 200, body: { hello: [], events: [], latest: 1 } }, { status: 200, body: { events: [], latest: 1 } }])
    h.state.hidden = true
    await h.conn.connect()
    expect(h.live()[0].ms).toBeGreaterThanOrEqual(30000)
    h.state.hidden = false
    h.conn.reconnectNow()
    await flush()
    expect(h.calls).toHaveLength(2)
    expect(h.calls[1].url).toBe("/api/events?after=1")
    expect(h.live()).toHaveLength(1)
  })

  it("never runs two polls at once", async () => {
    const h = harness([])
    void h.conn.connect()
    h.conn.reconnectNow()
    await flush()
    expect(h.calls).toHaveLength(1)
    expect(h.live()).toHaveLength(1)
  })

  it("send is refused before the connection opens, like the socket", async () => {
    const h = harness([])
    expect(h.conn.send(JSON.stringify({ type: "mission", text: "hi" }))).toBe(false)
    expect(h.calls).toHaveLength(0)
  })

  it("send posts one JSON message to /api/send, in order, and polls soon after", async () => {
    const h = harness([{ status: 200, body: { hello: [], events: [], latest: 0 } }, { status: 202 }, { status: 202 }])
    await h.conn.connect()
    expect(h.conn.send(JSON.stringify({ type: "mission", text: "hi" }))).toBe(true)
    expect(h.conn.send(JSON.stringify({ type: "steer", text: "go" }))).toBe(true)
    await flush()
    expect(h.calls[1].url).toBe("/api/send")
    expect(h.calls[1].init.method).toBe("POST")
    expect(h.calls[1].init.body).toBe(JSON.stringify({ type: "mission", text: "hi" }))
    expect((h.calls[1].init.headers as Record<string, string>).authorization).toBe(`Bearer ${CODE}`)
    expect(h.calls[2].init.body).toBe(JSON.stringify({ type: "steer", text: "go" }))
    expect(h.live().at(-1)!.ms).toBeLessThanOrEqual(500)
  })

  it("a 401 on send reports 4401", async () => {
    const h = harness([{ status: 200, body: { hello: [], events: [], latest: 0 } }, { status: 401 }])
    await h.conn.connect()
    h.conn.send(JSON.stringify({ type: "mission", text: "hi" }))
    await flush()
    expect(h.closed).toEqual([4401])
    expect(h.live()).toHaveLength(0)
  })

  it("a 503 on send closes and retries", async () => {
    const h = harness([{ status: 200, body: { hello: [], events: [], latest: 0 } }, { status: 503 }])
    await h.conn.connect()
    h.conn.send(JSON.stringify({ type: "mission", text: "hi" }))
    await flush()
    expect(h.closed).toEqual([1013])
    expect(h.live()).toHaveLength(1)
  })

  it("a 400 on send keeps the connection open", async () => {
    const h = harness([{ status: 200, body: { hello: [], events: [], latest: 0 } }, { status: 400 }])
    await h.conn.connect()
    h.conn.send(JSON.stringify({ type: "nope" }))
    await flush()
    expect(h.closed).toEqual([])
    expect(h.conn.isOpen()).toBe(true)
  })

  it("block stops polling", async () => {
    const h = harness([])
    await h.conn.connect()
    h.conn.block()
    expect(h.live()).toHaveLength(0)
    h.conn.reconnectNow()
    await flush()
    expect(h.calls).toHaveLength(1)
  })

  it("a 500 on send closes 1011 and retries", async () => {
    const h = harness([{ status: 200, body: { hello: [], events: [], latest: 0 } }, { status: 500 }])
    await h.conn.connect()
    h.conn.send(JSON.stringify({ type: "mission", text: "hi" }))
    await flush()
    expect(h.closed).toEqual([1011])
    expect(h.conn.isOpen()).toBe(false)
    expect(h.live()).toHaveLength(1)
    expect(h.live()[0].ms).toBe(1000)
  })

  it("a null or non-object poll body closes 1011 and keeps retrying", async () => {
    const h = harness([{ status: 200, raw: "null" }, { status: 200, raw: "[1]" }])
    await h.conn.connect()
    expect(h.closed).toEqual([1011])
    expect(h.live()).toHaveLength(1)
    await h.fire()
    expect(h.closed).toEqual([1011, 1011])
    expect(h.live()).toHaveLength(1)
  })

  it("an onOpen that throws does not stop polling", async () => {
    const h = harness([{ status: 200, body: { hello: [{ type: "settings" }], events: [], latest: 1 } }], { onOpen: () => { throw new Error("boom") } })
    await h.conn.connect()
    expect(h.got).toEqual([{ type: "settings" }])
    expect(h.live()).toHaveLength(1)
  })

  it("a send failure during an in-flight poll still gets hello on the next poll", async () => {
    let release!: (r: Reply) => void
    const gate = new Promise<Reply>((r) => { release = r })
    const h = harness([
      { status: 200, body: { hello: [], events: [], latest: 1 } },
      { gate },
      new TypeError("offline"),
      { status: 200, body: { hello: [{ type: "thread", messages: [] }], events: [], latest: 2 } },
    ])
    await h.conn.connect()
    const t = h.live().at(-1)!
    t.cleared = true
    const inFlight = t.fn()
    h.conn.send(JSON.stringify({ type: "mission", text: "hi" }))
    await flush()
    expect(h.closed).toEqual([1006])
    release({ status: 200, body: { events: [{ seq: 2, event: { type: "message", role: "agent", text: "x" } }], latest: 2 } })
    await inFlight
    await flush()
    expect(h.calls[3].url).toBe("/api/events?after=0&hello=1")
    expect(h.got).toEqual([{ type: "thread", messages: [] }])
    expect(h.opened).toEqual(["open", "open"])
  })

  it("a 404 from events means no house: show the card and stop", async () => {
    const h = harness([{ status: 404 }])
    await h.conn.connect()
    expect(h.noHouse).toEqual(["nohouse"])
    expect(h.live()).toHaveLength(0)
    h.conn.reconnectNow()
    await flush()
    expect(h.calls).toHaveLength(1)
  })

  it("stops polling after the tab has been hidden for 10 minutes, and resumes when visible", async () => {
    const h = harness([], { hidden: true })
    await h.conn.connect()
    expect(h.live()).toHaveLength(1)
    h.state.now = 9 * 60_000
    await h.fire()
    expect(h.live()).toHaveLength(1)
    h.state.now = 10 * 60_000
    await h.fire()
    expect(h.live()).toHaveLength(0)
    h.state.hidden = false
    h.conn.reconnectNow()
    await flush()
    expect(h.live()).toHaveLength(1)
    expect(h.live()[0].ms).toBeLessThan(30000)
  })

  it("a work_status send makes no fetch: the polls carry it", async () => {
    const h = harness([{ status: 200, body: { hello: [], events: [], latest: 0 } }])
    await h.conn.connect()
    expect(h.conn.send(JSON.stringify({ type: "work_status" }))).toBe(true)
    await flush()
    expect(h.calls).toHaveLength(1)
  })

  it("a poll body with workStatus delivers a work_status message after the events", async () => {
    const h = harness([
      { status: 200, body: { hello: [{ type: "settings" }], events: [], latest: 1, workStatus: null } },
      { status: 200, body: { events: [{ seq: 2, event: { type: "plan" } }], latest: 2, workStatus: { phase: "working" } } },
    ])
    await h.conn.connect()
    expect(h.got).toEqual([{ type: "settings" }, { type: "work_status", status: null }])
    await h.fire()
    expect(h.got.slice(2)).toEqual([{ type: "plan" }, { type: "work_status", status: { phase: "working" } }])
  })

  it("no work_status message when the body has no workStatus", async () => {
    const h = harness([{ status: 200, body: { hello: [{ type: "settings" }], events: [], latest: 1 } }])
    await h.conn.connect()
    expect(h.got).toEqual([{ type: "settings" }])
  })

  it("the hello poll asks hello=1; a normal poll never does", async () => {
    const h = harness([
      { status: 200, body: { hello: [{ type: "settings" }], events: [], latest: 4 } },
      { status: 200, body: { events: [], latest: 4 } },
    ])
    await h.conn.connect()
    expect(h.calls[0].url).toContain("hello=1")
    await h.fire()
    expect(h.calls[1].url).toBe("/api/events?after=4")
  })

  it("after hello on an empty log, polls after=0 without hello and delivers the events", async () => {
    const h = harness([
      { status: 200, body: { hello: [{ type: "settings" }], events: [], latest: 0 } },
      { status: 200, body: { hello: [{ type: "ignored" }], events: [{ seq: 1, event: { type: "plan" } }], latest: 1 } },
    ])
    await h.conn.connect()
    await h.fire()
    expect(h.calls[1].url).toBe("/api/events?after=0")
    expect(h.got).toEqual([{ type: "settings" }, { type: "plan" }])
  })
})
