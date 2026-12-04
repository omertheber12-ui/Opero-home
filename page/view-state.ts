import type { Phase, ViewState } from "../shared/types.js"

function asString(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function asPhase(value: unknown): Phase {
  if (value === "idle" || value === "running" || value === "waiting" || value === "signing-in") return value
  return "idle"
}

function asDriver(value: unknown): "user" | "agent" {
  return value === "user" ? "user" : "agent"
}

function asNeeds(value: unknown): ViewState["needs"] {
  if (!value || typeof value !== "object") return null
  const o = value as Record<string, unknown>
  const title = asString(o.title)
  const body = asString(o.body)
  const actionsRaw = Array.isArray(o.actions) ? o.actions : []
  const actions = actionsRaw.filter(
    (a): a is "approve" | "not-now" | "review" => a === "approve" || a === "not-now" || a === "review",
  )
  if (!title && !body && actions.length === 0) return null
  return { title, body, actions }
}

function asNow(value: unknown): ViewState["now"] {
  if (!value || typeof value !== "object") return null
  const o = value as Record<string, unknown>
  const step = typeof o.step === "number" ? o.step : 0
  const total = typeof o.total === "number" ? o.total : 0
  const line = asString(o.line)
  const site = asString(o.site)
  if (!line && !site && step === 0 && total === 0) return null
  return { step, total, line, site }
}

function asPlan(value: unknown): ViewState["plan"] {
  if (!value || typeof value !== "object") return null
  const o = value as Record<string, unknown>
  const end = asString(o.end)
  const current = typeof o.current === "number" ? o.current : 0
  const stepsRaw = Array.isArray(o.steps) ? o.steps : []
  const steps = stepsRaw
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map((s) => ({
      id: asString(s.id),
      text: asString(s.text),
      done: Boolean(s.done),
    }))
  if (!end && steps.length === 0) return null
  return { end, steps, current }
}

function asActivity(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((line): line is string => typeof line === "string" && line.trim() !== "")
}

function asThread(value: unknown): ViewState["thread"] {
  if (!Array.isArray(value)) return []
  return value
    .filter((line): line is Record<string, unknown> => Boolean(line) && typeof line === "object")
    .map((line) => ({
      role: line.role === "user" ? ("user" as const) : ("agent" as const),
      text: asString(line.text),
    }))
}

function asScreen(value: unknown): ViewState["screen"] {
  if (!value || typeof value !== "object") return { hidden: false, image: null }
  const o = value as Record<string, unknown>
  return {
    hidden: Boolean(o.hidden),
    image: typeof o.image === "string" ? o.image : null,
  }
}

/** Reset home needs dismiss when needs clear or meaningfully change. */
export function shouldClearDismissNeeds(
  prev: ViewState["needs"],
  next: ViewState["needs"],
): boolean {
  if (!next) return true
  if (!prev) return true
  if (prev.title !== next.title || prev.body !== next.body) return true
  if (JSON.stringify(prev.actions) !== JSON.stringify(next.actions)) return true
  return false
}

/** Joint certificate: ignore non-state; coerce missing fields; never close the socket. */
export function acceptViewState(raw: unknown): ViewState | null {
  if (!raw || typeof raw !== "object") return null
  const o = raw as Record<string, unknown>
  if (o.type !== "state") return null
  return {
    type: "state",
    greeting: asString(o.greeting),
    homeLine: asString(o.homeLine),
    needs: asNeeds(o.needs),
    now: asNow(o.now),
    today: Array.isArray(o.today) ? o.today.map((line) => asString(line)) : [],
    next: asString(o.next),
    thread: asThread(o.thread),
    plan: asPlan(o.plan),
    phase: asPhase(o.phase),
    driver: asDriver(o.driver),
    screen: asScreen(o.screen),
    activity: asActivity(o.activity),
  }
}