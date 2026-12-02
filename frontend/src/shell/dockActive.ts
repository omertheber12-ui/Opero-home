import type { HashRoute } from "./router"
import type { DockSlot } from "../components/Dock"

export function dockActiveFromRoute(
  route: HashRoute,
  computerOverlayOpen: boolean,
): DockSlot {
  if (computerOverlayOpen) return "computer"
  if (route === "account") return "profile"
  if (route === "intro") return "home"
  return route
}