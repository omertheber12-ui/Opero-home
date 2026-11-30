export const BIND_HOST = "127.0.0.1"
export const PAGE_PORT = 8788
export const HOUSE_WS_URL = "ws://127.0.0.1:8787"
// The Vercel house, on the same origin as the page: HTTP, not a socket.
export const CLOUD_HOUSE_URL = "/api"

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"])

// Pure: which house should this page talk to?
export function houseUrlFor(location, cloud = CLOUD_HOUSE_URL) {
  return LOCAL_HOSTS.has(location.hostname) ? HOUSE_WS_URL : cloud
}

// The "not connected to a house yet" card shows when there is nothing to connect to.
export function needsHouse(demo, houseUrl) {
  return !demo && !houseUrl
}

// ?house= is a dev override: only honoured on localhost, so a crafted link can't
// point a deployed page (and its stored access code) at another server.
export function resolveHouse(location, params, cloud = CLOUD_HOUSE_URL) {
  const base = houseUrlFor(location, cloud)
  return base === HOUSE_WS_URL ? params.get("house") || base : base
}

// ws:// and wss:// are a socket house; anything else (/api, https://...) is the HTTP house.
export function transportFor(url) {
  return /^wss?:\/\//i.test(url) ? "ws" : "http"
}
