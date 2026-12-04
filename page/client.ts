import type { ClientFrame, ViewState } from "../shared/types.js"
import { render } from "./render.js"
import { parseRoute, routeHash, type Route } from "./route.js"
import { mapClick, mapComposerSubmit } from "./actions.js"
import { acceptViewState, shouldClearDismissNeeds } from "./view-state.js"

let route: Route = parseRoute(location.hash)
let latest: ViewState | null = null
let planOpen = false
let dismissNeedsOnHome = false
let openToday = false

const app = document.querySelector("#app") as HTMLElement
const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`)

function draw(): void {
  // Joint certificate: wait for one full ViewState before drawing house-backed screens.
  if (!latest) return
  app.innerHTML = render(latest, route, { planOpen, dismissNeedsOnHome })
  if (openToday) {
    const list = app.querySelector("#today-list")
    const toggle = app.querySelector("#today-toggle")
    if (list instanceof HTMLElement) list.hidden = false
    if (toggle instanceof HTMLElement) toggle.setAttribute("aria-expanded", "true")
    openToday = false
  }
  history.replaceState(null, "", routeHash(route))
}

function send(frame: ClientFrame): void {
  // Only ClientFrame variants from the joint certificate. Never empty text (callers trim first).
  socket.send(JSON.stringify(frame))
}

socket.addEventListener("message", (event) => {
  let parsed: unknown
  try {
    parsed = JSON.parse(String(event.data))
  } catch {
    // Not JSON → ignore. Keep the socket open.
    return
  }
  const state = acceptViewState(parsed)
  if (!state) return
  if (shouldClearDismissNeeds(latest?.needs ?? null, state.needs)) {
    dismissNeedsOnHome = false
  }
  latest = state
  draw()
})

window.addEventListener("hashchange", () => {
  route = parseRoute(location.hash)
  draw()
})

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement
  const dead = target.closest("[data-dead='true']")
  if (dead) {
    event.preventDefault()
    return
  }
  const el = target.closest("[id]") as HTMLElement | null
  if (!el || !latest) return
  if (el.id === "composer" || el.id === "composer-input" || el.id === "composer-send") return
  if (el.id === "today-toggle") {
    const list = app.querySelector("#today-list")
    if (list instanceof HTMLElement) {
      list.hidden = !list.hidden
      el.setAttribute("aria-expanded", list.hidden ? "false" : "true")
    }
    return
  }
  const result = mapClick(el.id, latest, route)
  if (result.route) route = result.route
  if (result.planOpen !== undefined) planOpen = result.planOpen
  if (result.dismissNeedsOnHome) dismissNeedsOnHome = true
  if (result.openToday) openToday = true
  // Vault / Account / dock / watch / plan open·close: route or UI only — frame stays undefined.
  if (result.frame) send(result.frame)
  draw()
})

app.addEventListener("input", (event) => {
  const target = event.target
  if (!(target instanceof HTMLInputElement) || target.id !== "composer-input") return
  const sendBtn = app.querySelector("#composer-send")
  if (sendBtn instanceof HTMLButtonElement) sendBtn.hidden = target.value.trim() === ""
})

app.addEventListener("submit", (event) => {
  event.preventDefault()
  const input = app.querySelector("#composer-input")
  const text = input instanceof HTMLInputElement ? input.value : ""
  const result = mapComposerSubmit(text, route)
  if (result.frame) send(result.frame)
  if (input instanceof HTMLInputElement) input.value = ""
  const sendBtn = app.querySelector("#composer-send")
  if (sendBtn instanceof HTMLButtonElement) sendBtn.hidden = true
})

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && route === "computer") {
    route = "chat"
    planOpen = false
    draw()
  }
})