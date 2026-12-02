import { useSyncExternalStore } from "react"

export type HashRoute = "home" | "chat" | "vault" | "account" | "intro"

const VALID_ROUTES: readonly HashRoute[] = [
  "home",
  "chat",
  "vault",
  "account",
  "intro",
] as const

const LEGACY_ROUTES = new Set(["house", "insurance"])

const VALID_SET = new Set<string>(VALID_ROUTES)

export function hashSegment(hash: string): string {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash
  return raw.split("/")[0] ?? ""
}

export function isDevHash(hash: string): boolean {
  return hash.startsWith("#dev/")
}

/** Maps a hash string to a route id without touching location. */
export function parseHash(hash: string): HashRoute {
  const segment = hashSegment(hash)
  if (LEGACY_ROUTES.has(segment)) return "chat"
  if (VALID_SET.has(segment)) return segment as HashRoute
  return "home"
}

/** Rewrite legacy or unknown hashes; leaves `#intro` and other valid routes intact. */
export function ensureCanonicalHash(): HashRoute {
  const segment = hashSegment(window.location.hash)
  if (LEGACY_ROUTES.has(segment)) {
    window.location.replace("#chat")
    return "chat"
  }
  if (segment === "" || !VALID_SET.has(segment)) {
    window.location.replace("#home")
    return "home"
  }
  return segment as HashRoute
}

function subscribeHash(onStoreChange: () => void): () => void {
  window.addEventListener("hashchange", onStoreChange)
  return () => window.removeEventListener("hashchange", onStoreChange)
}

function getClientHash(): string {
  return window.location.hash
}

function getServerHash(): string {
  return ""
}

export function useHashRoute(): HashRoute {
  const hash = useSyncExternalStore(subscribeHash, getClientHash, getServerHash)
  return parseHash(hash)
}