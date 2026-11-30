import { describe, expect, it } from "vitest"
import { createConnection, STABLE_MS } from "../connection.mjs"

class FakeSocket {
  static all: FakeSocket[] = []
  readyState = 0
  listeners: Record<string, Array<(e: any) => void>> = {}
  constructor(public url: string, public protocols?: string[]) {
    if (url === "bad") throw Object.assign(new Error("bad"), { name: "SyntaxError" })
    FakeSocket.all.push(this)
  }
  addEventListener(t: string, f: (e: any) => void) { (this.listeners[t] ||= []).push(f) }
  emit(t: string, e: any = {}) { for (const f of this.listeners[t] || []) f(e) }
  open() { this.readyState = 1; this.emit("open") }
  close(code = 1006) { this.readyState = 3; this.emit("close", { code }) }
  send() {}
}

function setup(opts: any = {}) {
  FakeSocket.all = []
  const timers: Array<{ id: number; at: number; fn: () => void }> = []
  let now = 0, next = 1
  const events: string[] = []
  const conn = createConnection({
    url: opts.url ?? "wss://house.example",
    getCode: () => opts.code ?? "",
    WebSocketImpl: FakeSocket as any,
    setTimeout: (fn: () => void, ms: number) => { const id = next++; timers.push({ id, at: now + ms, fn }); return id },
    clearTimeout: (id: number) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1) },
    random: () => 0.5,
    isHidden: () => !!opts.hidden?.(),
    onOpen: () => events.push("open"),
    onClose: (e: any) => events.push("close:" + e.code),
    onBadUrl: () => events.push("badurl"),
  })
  const advance = (ms: number) => {
    now += ms
    for (const t of timers.filter((x) => x.at <= now).sort((a, b) => a.at - b.at)) {
      timers.splice(timers.indexOf(t), 1)
      t.fn()
    }
  }
  return { conn, timers, advance, events, last: () => FakeSocket.all[FakeSocket.all.length - 1] }
}

describe("createConnection", () => {
  it("backs off 1/2/5/10/15/15s", () => {
    const s = setup()
    s.conn.connect()
    for (const wait of [1000, 2000, 5000, 10000, 15000, 15000]) {
      s.last().close()
      expect(s.timers).toHaveLength(1)
      expect(s.timers[0].at - 0).toBeGreaterThan(0)
      const before = FakeSocket.all.length
      s.advance(wait * 0.8 - 1)
      expect(FakeSocket.all.length).toBe(before)
      s.advance(wait * 0.4 + 2)
      expect(FakeSocket.all.length).toBe(before + 1)
    }
  })
  it("stops after 4401", () => {
    const s = setup()
    s.conn.connect()
    s.last().close(4401)
    expect(s.timers).toHaveLength(0)
    s.conn.reconnectNow()
    expect(FakeSocket.all).toHaveLength(1)
    s.conn.unblock()
    s.conn.reconnectNow()
    expect(FakeSocket.all).toHaveLength(2)
  })
  it("ignores a late close from an old socket", () => {
    const s = setup()
    s.conn.connect()
    const old = s.last()
    old.close()
    s.advance(2000)
    const fresh = s.last()
    fresh.open()
    s.events.length = 0
    old.close()
    expect(s.events).toEqual([])
    expect(s.timers.filter((t) => t.at > 0).length).toBe(1) // only the stability timer
  })
  it("does not open a second socket while connecting", () => {
    const s = setup()
    s.conn.connect()
    s.conn.reconnectNow()
    s.conn.connect()
    expect(FakeSocket.all).toHaveLength(1)
  })
  it("passes exactly the subprotocols, never the code in the url", () => {
    const a = setup({ code: "secretcode1" })
    a.conn.connect()
    expect(a.last().protocols).toEqual(["opero-access", "secretcode1"])
    expect(a.last().url).not.toContain("secretcode1")
    const b = setup()
    b.conn.connect()
    expect(b.last().protocols).toBeUndefined()
  })
  it("resets back-off only after 5s open", () => {
    const s = setup()
    s.conn.connect()
    s.last().close(); s.advance(1200)
    s.last().close(); s.advance(2400)
    s.last().open(); s.advance(STABLE_MS - 1)
    s.last().close()
    expect(s.timers[0].at).toBeGreaterThan(0)
    s.advance(5000 * 0.8 - 1) // next wait is the 3rd step (5s)
    expect(FakeSocket.all).toHaveLength(3)
    s.advance(5000)
    s.last().open(); s.advance(STABLE_MS + 1)
    s.last().close()
    const n = FakeSocket.all.length
    s.advance(1200)
    expect(FakeSocket.all).toHaveLength(n + 1)
  })
  it("does not schedule while hidden, and reports a bad url without retrying", () => {
    const s = setup({ hidden: () => true })
    s.conn.connect()
    s.last().close()
    expect(s.timers).toHaveLength(0)
    s.conn.reconnectNow()
    expect(FakeSocket.all).toHaveLength(2)
    const t = setup({ url: "bad" })
    t.conn.connect()
    expect(t.events).toEqual(["badurl"])
    expect(t.timers).toHaveLength(0)
  })
})
