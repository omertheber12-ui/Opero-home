// The house over HTTP (the Vercel house): poll GET {base}/events, post to {base}/send.
// Same interface as createConnection in connection.mjs, so the page does not care which
// one it has: onMessage gets { data: "<json>" } like a socket message, send takes the
// JSON text and returns a boolean at once. No DOM; everything is injected.
import { BACKOFF_MS } from "./connection.mjs"

export const POLL_BUSY_MS = 1000
// Each empty poll in a row waits a little longer, up to the last value.
export const POLL_IDLE_MS = [1500, 3000, 5000]
export const POLL_HIDDEN_MS = 30000
export const POLL_AFTER_SEND_MS = 300
// A tab hidden this long stops polling; reconnectNow() (on visibilitychange) resumes it.
export const HIDDEN_STOP_MS = 10 * 60_000

export function createHttpConnection({
  base,
  getCode = () => "",
  fetchImpl = (url, init) => globalThis.fetch(url, init),
  setTimeout: setT = globalThis.setTimeout.bind(globalThis),
  clearTimeout: clearT = globalThis.clearTimeout.bind(globalThis),
  random = Math.random,
  isHidden = () => false,
  now = () => Date.now(),
  onOpen = () => {},
  onClose = () => {},
  onMessage = () => {},
  // 404 from the events route: this deploy has the page but no house.
  onNoHouse = () => {},
}) {
  let open = false
  let blocked = false
  let polling = false
  // Ask for the hello bundle (hello=1) on every (re)connect, as the socket sends it on connect.
  let needHello = true
  let after = 0
  let step = 0
  let idle = 0
  let timer = null
  let hiddenSince = null
  let outbox = Promise.resolve()

  // The access code goes in a header only: never in the URL.
  function headers(json) {
    const h = {}
    if (json) h["content-type"] = "application/json"
    const code = getCode()
    if (code) h.authorization = `Bearer ${code}`
    return h
  }

  // A throwing page handler must not stop the poll loop.
  function guard(fn) {
    try {
      fn()
    } catch (error) {
      globalThis.reportError?.(error)
    }
  }

  function deliver(event) {
    guard(() => onMessage({ data: JSON.stringify(event) }))
  }

  function clear() {
    if (timer) { clearT(timer); timer = null }
  }

  function wait(ms) {
    clear()
    if (blocked) return
    const hidden = isHidden()
    if (!hidden) hiddenSince = null
    else if (hiddenSince === null) hiddenSince = now()
    else if (now() - hiddenSince >= HIDDEN_STOP_MS) return
    timer = setT(() => { timer = null; return poll() }, hidden ? Math.max(ms, POLL_HIDDEN_MS) : ms)
  }

  // 4401: wrong or missing code; stop until unblock(). 1013: house not configured (503);
  // 1011: other server error; 1006: no network. All but 4401 retry with back-off.
  function fail(code) {
    open = false
    needHello = true
    idle = 0
    if (code === 4401) { blocked = true; clear() }
    onClose({ code })
    if (blocked) return
    const backoff = BACKOFF_MS[Math.min(step, BACKOFF_MS.length - 1)]
    step += 1
    wait(Math.round(backoff * (0.8 + 0.4 * random())))
  }

  async function poll() {
    if (blocked || polling) return
    clear()
    polling = true
    const hello = needHello
    let body
    try {
      // hello=1 asks for the hello bundle; without it, after=0 is just "every event".
      const res = await fetchImpl(`${base}/events?after=${hello ? "0&hello=1" : after}`, {
        method: "GET",
        headers: headers(false),
        cache: "no-store",
      })
      if (res.status === 401) { polling = false; fail(4401); return }
      if (res.status === 404) { polling = false; noHouse(); return }
      if (!res.ok) { polling = false; fail(res.status === 503 ? 1013 : 1011); return }
      body = await res.json()
    } catch {
      polling = false
      fail(1006)
      return
    }
    polling = false
    if (blocked) return
    if (!body || typeof body !== "object" || Array.isArray(body)) { fail(1011); return }
    // A send failed while this poll was out: that was a disconnect, so start over with hello.
    if (!hello && needHello) return poll()
    const latest = Number.isFinite(body?.latest) ? body.latest : 0
    // The house was reset: its log starts again below where we are. Start over with hello.
    if (!hello && latest < after) {
      needHello = true
      return poll()
    }
    if (!open) { open = true; step = 0; guard(onOpen) }
    const events = Array.isArray(body.events) ? body.events : []
    // On hello the log is not replayed: hello is the current state, and replaying old
    // lines on top of its thread would show them twice.
    if (hello) for (const event of Array.isArray(body.hello) ? body.hello : []) deliver(event)
    else for (const row of events) if (row && row.event) deliver(row.event)
    // Every poll carries the work status, so the page never has to ask for it over HTTP.
    if (Object.hasOwn(body, "workStatus")) deliver({ type: "work_status", status: body.workStatus })
    if (body.screen) deliver(body.screen)
    if (hello) needHello = false
    after = latest
    const busy = !hello && (events.length > 0 || Boolean(body.screen))
    idle = busy ? 0 : idle + 1
    wait(busy ? POLL_BUSY_MS : POLL_IDLE_MS[Math.min(idle - 1, POLL_IDLE_MS.length - 1)])
  }

  function noHouse() {
    blocked = true
    clear()
    if (open) { open = false; onClose({ code: 1011 }) }
    guard(onNoHouse)
  }

  async function post(text) {
    if (!open || blocked) return
    let res
    try {
      res = await fetchImpl(`${base}/send`, { method: "POST", headers: headers(true), body: text, cache: "no-store" })
    } catch {
      if (open) fail(1006)
      return
    }
    if (res.status === 401) { fail(4401); return }
    if (res.status >= 500) { if (open) fail(res.status === 503 ? 1013 : 1011); return }
    // 400, 404 or 413: this one message was refused; the connection is fine.
    if (!res.ok) return
    // Something is happening: look soon, and keep looking quickly.
    idle = 0
    if (open && !polling) wait(POLL_AFTER_SEND_MS)
  }

  return {
    connect: () => poll(),
    // Page came back or network returned: look now, unless refused or already looking.
    reconnectNow() {
      if (blocked || polling) return
      void poll()
    },
    block() { blocked = true; clear() },
    unblock() { blocked = false; step = 0 },
    isOpen: () => open,
    // Messages go out one at a time, in order, like on a socket.
    send(text) {
      if (!open || blocked) return false
      // The polls already carry the work status; posting this would cost a house call each time.
      if (isWorkStatus(text)) return true
      outbox = outbox.then(() => post(text))
      return true
    },
  }
}

function isWorkStatus(text) {
  try {
    return JSON.parse(text)?.type === "work_status"
  } catch {
    return false
  }
}
