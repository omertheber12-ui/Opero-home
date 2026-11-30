import { createHash, timingSafeEqual } from "node:crypto"
import type { IncomingMessage } from "node:http"
import type { WebSocket } from "ws"

export const ACCESS_PROTOCOL = "opero-access"
export const ACCESS_CLOSE_CODE = 4401
const PUBLIC_MIN_LENGTH = 24
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"])

export function checkAccessCodeFormat(code: string): boolean {
  return /^[A-Za-z0-9_-]{6,64}$/.test(code)
}

export function codeFromProtocols(header: string | undefined): string | null {
  if (!header) return null
  const tokens = header.split(",").map((token) => token.trim())
  const at = tokens.indexOf(ACCESS_PROTOCOL)
  if (at < 0) return null
  return tokens[at + 1] || null
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest()
}

/** Constant-time compare of two codes (hashed first, so their lengths do not leak). */
export function sameCode(given: string, expected: string): boolean {
  return timingSafeEqual(digest(given), digest(expected))
}

export function accessAllowed(header: string | undefined, expected: string | undefined): boolean {
  if (!expected) return true
  const given = codeFromProtocols(header)
  if (given === null) return false
  return sameCode(given, expected)
}

export function startupProblem(host: string, code: string | undefined): string | null {
  if (code !== undefined && code !== "") {
    if (!checkAccessCodeFormat(code)) return "OPERO_ACCESS_CODE must be 6 to 64 characters: letters, digits, - or _."
    if (!LOOPBACK_HOSTS.has(host) && code.length < PUBLIC_MIN_LENGTH) {
      return `OPERO_ACCESS_CODE must be at least ${PUBLIC_MIN_LENGTH} characters when HOST is reachable from outside. Try: openssl rand -hex 24`
    }
    return null
  }
  if (!LOOPBACK_HOSTS.has(host)) return `HOST is ${host}, which is reachable from outside. Set OPERO_ACCESS_CODE first.`
  return null
}

/** Picks the access subprotocol so a browser handshake succeeds. */
export function selectAccessProtocol(protocols: Set<string>): string | false {
  return protocols.has(ACCESS_PROTOCOL) ? ACCESS_PROTOCOL : false
}

/** Returns true when the socket may continue. Otherwise it is closed and nothing has been sent. */
export function guardConnection(socket: WebSocket, request: IncomingMessage, expected: string | undefined): boolean {
  const header = request.headers["sec-websocket-protocol"]
  if (accessAllowed(Array.isArray(header) ? header.join(",") : header, expected)) return true
  socket.close(ACCESS_CLOSE_CODE, "Access code needed")
  setTimeout(() => socket.terminate(), 1000).unref()
  return false
}
