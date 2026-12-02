import { useSyncExternalStore } from "react"
import { ACTIVITY_OPEN_KEY } from "./activityOpen"

const STORAGE_KEY = ACTIVITY_OPEN_KEY

function readDefaultOpen(): boolean {
  if (typeof window === "undefined") return false
  const query = new URLSearchParams(window.location.search)
  if (query.get("activity") === "open") {
    sessionStorage.setItem(STORAGE_KEY, "1")
    return true
  }
  return sessionStorage.getItem(STORAGE_KEY) === "1"
}

function subscribeActivityFlag(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange)
  return () => window.removeEventListener("hashchange", onChange)
}

export function useActivityDefaultOpen(): boolean {
  return useSyncExternalStore(subscribeActivityFlag, readDefaultOpen, () => false)
}