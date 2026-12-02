import { useSocketStore } from "./socketStore.tsx"

/** Fixtures stay default until Wave 6 unless explicitly disabled. */
export function fixturesEnabled(hasLiveStore: boolean): boolean {
  if (typeof window !== "undefined") {
    const param = new URLSearchParams(window.location.search).get("fixture")
    if (param === "0") return false
    if (param === "1") return true
  }
  if (import.meta.env.VITE_FIXTURES === "0") return false
  if (import.meta.env.VITE_FIXTURES === "1") return true
  if (!hasLiveStore) return true
  return true
}

export function useFixtures(): boolean {
  const store = useSocketStore()
  return fixturesEnabled(store !== null)
}