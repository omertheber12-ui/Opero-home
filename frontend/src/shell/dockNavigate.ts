import type { DockSlot } from "../components/Dock"
import { setComputerOverlayOpen } from "./computerOverlay"

export function navigateDock(slot: DockSlot): void {
  if (slot === "computer") {
    setComputerOverlayOpen(true)
    return
  }
  setComputerOverlayOpen(false)
  const hash =
    slot === "profile" ? "#account" : slot === "chat" ? "#chat" : `#${slot}`
  if (window.location.hash !== hash) {
    window.location.hash = hash
  }
}

export function dockVisible(route: string, computerOverlayOpen: boolean): boolean {
  return route !== "intro" && !computerOverlayOpen
}