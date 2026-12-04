export type Step = { id: string; text: string; site: string; doneWhen: string }
export type FrozenPlan = { end: string; steps: Step[] }
export type StepRow = {
  stepId: string
  tool: "goto" | "act" | "extract"
  url: string
  result: string
  pageText: string
}
export type Fact = { at: number; end: string; evidence: string }

export type ClientFrame =
  | { type: "mission"; text: string }
  | { type: "steer"; text: string }
  | { type: "answer"; action: "approve" | "not-now" | "review" }
  | { type: "driver"; who: "user" | "agent" }

export type Phase = "idle" | "running" | "waiting" | "signing-in"

export type ViewState = {
  type: "state"
  greeting: string
  homeLine: string
  needs: { title: string; body: string; actions: Array<"approve" | "not-now" | "review"> } | null
  now: { step: number; total: number; line: string; site: string } | null
  today: string[]
  next: string
  thread: Array<{ role: "user" | "agent"; text: string }>
  plan: { end: string; steps: Array<{ id: string; text: string; done: boolean }>; current: number } | null
  phase: Phase
  driver: "user" | "agent"
  screen: { hidden: boolean; image: string | null }
  /** Live tool/thinking crumbs under the agent bubble. Omit or [] when idle. */
  activity?: string[]
}

/** Joint certificate: ignore bad frames; keep the socket open. */
export function parseClientFrame(raw: string): ClientFrame | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  if (record.type === "mission" || record.type === "steer") {
    if (typeof record.text !== "string") return null
    return { type: record.type, text: record.text }
  }
  if (record.type === "answer") {
    if (record.action !== "approve" && record.action !== "not-now" && record.action !== "review") return null
    return { type: "answer", action: record.action }
  }
  if (record.type === "driver") {
    if (record.who !== "user" && record.who !== "agent") return null
    return { type: "driver", who: record.who }
  }
  return null
}
