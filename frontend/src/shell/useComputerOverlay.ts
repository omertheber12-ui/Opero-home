import { useSyncExternalStore } from "react"
import {
  getComputerOverlayOpen,
  subscribeComputerOverlay,
} from "./computerOverlay"

export function useComputerOverlay(): boolean {
  return useSyncExternalStore(
    subscribeComputerOverlay,
    getComputerOverlayOpen,
    () => false,
  )
}

export { setComputerOverlayOpen } from "./computerOverlay"