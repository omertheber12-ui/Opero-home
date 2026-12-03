import { freezePlan } from "./plan.js"
import type { FrozenPlan, Step, StepRow } from "../shared/types.js"

function parseStep(value: unknown): Step | null {
  if (!value || typeof value !== "object") return null
  const step = value as Record<string, unknown>
  if (typeof step.id !== "string" || typeof step.text !== "string") return null
  if (typeof step.site !== "string" || typeof step.doneWhen !== "string") return null
  if (!step.id.trim() || !step.text.trim() || !step.site.trim() || !step.doneWhen.trim()) return null
  return { id: step.id, text: step.text, site: step.site, doneWhen: step.doneWhen }
}

export function parsePlan(value: unknown): FrozenPlan | null {
  if (!value || typeof value !== "object") return null
  const record = value as Record<string, unknown>
  if (typeof record.end !== "string" || !record.end.trim() || !Array.isArray(record.steps)) return null
  const steps = record.steps.map(parseStep).filter((step): step is Step => step !== null)
  if (steps.length === 0) return null
  return freezePlan({ end: record.end, steps })
}

export function planPrompt(text: string, log: StepRow[]): string {
  return `Write the plan as JSON with end and steps. Each step has id, text, site, and doneWhen. The end must be words that will appear on the page.\n${text}\n${JSON.stringify(log)}`
}

export function revisePrompt(text: string, plan: FrozenPlan, log: StepRow[]): string {
  return `Revise the plan as JSON with end and steps. Keep done steps in the log. The end must be words that will appear on the page.\n${text}\n${JSON.stringify(plan)}\n${JSON.stringify(log)}`
}
