import type { ViewState } from "../shared/types.js"
import type { Route } from "./route.js"
import { dock, type DockSlot } from "./dock.js"
import { home } from "./home.js"
import { chat } from "./chat.js"
import { computer } from "./computer.js"
import { notBuilt } from "./not-built.js"

function dockSlot(route: Route): DockSlot {
  if (route === "chat") return "chat"
  if (route === "computer") return "computer"
  if (route === "vault") return "vault"
  if (route === "account") return "profile"
  return "home"
}

export function render(
  state: ViewState,
  route: Route,
  ui: { planOpen?: boolean; dismissNeedsOnHome?: boolean } = {},
): string {
  // Home with a visible needs card → orb dot off. Everywhere else with needs → orb on.
  const showNeedsOnHome = Boolean(state.needs) && !ui.dismissNeedsOnHome
  const orbPending = Boolean(state.needs) && !(route === "home" && showNeedsOnHome)

  if (route === "vault" || route === "account") {
    return `${notBuilt()}${dock({ active: dockSlot(route), pending: orbPending })}`
  }
  if (route === "computer") {
    return computer(state, { planOpen: ui.planOpen })
  }
  if (route === "chat") {
    return `${chat(state)}${dock({ active: "chat", pending: orbPending })}`
  }
  const homeView = showNeedsOnHome ? state : { ...state, needs: null }
  return `${home(homeView)}${dock({ active: "home", pending: orbPending })}`
}