// One WebSocket to the house, with back-off reconnect. No DOM; everything is injected.
export const BACKOFF_MS = [1000, 2000, 5000, 10000, 15000]
export const STABLE_MS = 5000
const CONNECTING = 0
const OPEN = 1

export function createConnection({
  url,
  getCode = () => "",
  WebSocketImpl = globalThis.WebSocket,
  setTimeout: setT = globalThis.setTimeout.bind(globalThis),
  clearTimeout: clearT = globalThis.clearTimeout.bind(globalThis),
  random = Math.random,
  isHidden = () => false,
  onOpen = () => {},
  onClose = () => {},
  onMessage = () => {},
  onBadUrl = () => {},
}) {
  let socket = null
  let blocked = false
  let step = 0
  let retryTimer = null
  let stableTimer = null

  const busy = () => socket && (socket.readyState === CONNECTING || socket.readyState === OPEN)

  function schedule() {
    if (!url || blocked || retryTimer || isHidden()) return
    const base = BACKOFF_MS[Math.min(step, BACKOFF_MS.length - 1)]
    step += 1
    const wait = Math.round(base * (0.8 + 0.4 * random()))
    retryTimer = setT(() => { retryTimer = null; connect() }, wait)
  }

  function connect() {
    if (!url) return
    if (retryTimer) { clearT(retryTimer); retryTimer = null }
    if (busy()) return
    const code = getCode()
    let ws
    try {
      ws = code ? new WebSocketImpl(url, ["opero-access", code]) : new WebSocketImpl(url)
    } catch (error) {
      if (error && error.name === "SyntaxError") { blocked = true; onBadUrl(error) } else schedule()
      return
    }
    socket = ws
    ws.addEventListener("open", () => {
      if (ws !== socket) return
      if (stableTimer) clearT(stableTimer)
      stableTimer = setT(() => { stableTimer = null; step = 0 }, STABLE_MS)
      onOpen()
    })
    ws.addEventListener("close", (event) => {
      if (ws !== socket) return
      if (stableTimer) { clearT(stableTimer); stableTimer = null }
      if (event && event.code === 4401) blocked = true
      onClose(event)
      if (!blocked) schedule()
    })
    ws.addEventListener("message", (event) => { if (ws === socket) onMessage(event) })
  }

  return {
    connect,
    // Page came back or network returned: try now, unless refused or already connecting.
    reconnectNow() {
      if (!url || blocked || busy()) return
      connect()
    },
    block() { blocked = true; if (retryTimer) { clearT(retryTimer); retryTimer = null } },
    unblock() { blocked = false; step = 0 },
    isOpen: () => !!socket && socket.readyState === OPEN,
    send(text) {
      if (!socket || socket.readyState !== OPEN) return false
      socket.send(text)
      return true
    },
  }
}
