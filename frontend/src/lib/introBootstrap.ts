import { hashSegment, isDevHash } from "../shell/router"

export function shouldForceIntroOnLoad(): boolean {
  if (typeof window === "undefined") return false
  if (import.meta.env.MODE === "test") return false
  if (typeof navigator !== "undefined" && navigator.webdriver) return false
  if (isDevHash(window.location.hash)) return false
  return hashSegment(window.location.hash) !== "intro"
}

export function forceIntroIfNeeded(): void {
  if (!shouldForceIntroOnLoad()) return
  window.location.replace("#intro")
}