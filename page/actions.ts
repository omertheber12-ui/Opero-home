import type { ClientFrame, ViewState } from "../shared/types.js"
import type { Route } from "./route.js"
import { COPY } from "./copy.js"

export type ClickResult = {
  route?: Route
  frame?: ClientFrame
  planOpen?: boolean
  dismissNeedsOnHome?: boolean
  openToday?: boolean
}

export function mapClick(id: string, state: ViewState, route: Route): ClickResult {
  if (id === "dock-home") return { route: "home" }
  if (id === "dock-opero") return { route: "chat" }
  if (id === "dock-computer") return { route: "computer" }
  if (id === "dock-vault") return { route: "vault" }
  if (id === "dock-account") return { route: "account" }
  if (id === "now-watch" || id === "status-strip") return { route: "computer" }
  if (id === "computer-close") return { route: route === "computer" ? "chat" : route }
  if (id === "plan-open") return { planOpen: true }
  if (id === "plan-close") return { planOpen: false }
  if (id === "prompt-today") return { route: "home", openToday: true }
  if (id === "prompt-ok") return { route: "home" }
  if (id === "prompt-insurance") return { frame: { type: "mission", text: COPY.promptInsurance } }
  if (id === "needs-approve") return { frame: { type: "answer", action: "approve" } }
  if (id === "needs-not-now") return { frame: { type: "answer", action: "not-now" }, dismissNeedsOnHome: true }
  if (id === "needs-review") return { route: "chat", frame: { type: "answer", action: "review" } }
  if (id === "skip-c") return { frame: { type: "steer", text: COPY.skipC } }
  if (id === "also-home") return { frame: { type: "steer", text: COPY.alsoHome } }
  if (id === "take-over") return { frame: { type: "driver", who: "user" } }
  if (id === "give-back") return { frame: { type: "driver", who: "agent" } }
  void state
  return {}
}

export function mapComposerSubmit(text: string, route: Route): ClickResult {
  const trimmed = text.trim()
  if (!trimmed) return {}
  if (route === "computer") return { frame: { type: "steer", text: trimmed } }
  return { frame: { type: "mission", text: trimmed } }
}