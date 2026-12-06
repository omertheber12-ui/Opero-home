import type { Outcome, Step } from "./types.js"

const OUTCOME_RANK: Record<Outcome, number> = { read: 0, navigate: 1, transact: 2 }

const TRANSACT_WORDS =
  /\b(pay|payment|buy|purchase|order|book|booking|delete|send|subscribe|transfer|checkout|refund)\b/i

export function parseOutcome(value: unknown): Outcome {
  if (value === "navigate" || value === "transact" || value === "read") return value
  return "read"
}

/** Only raise severity: read < navigate < transact. */
export function raiseOutcome(current: Outcome, next: Outcome): Outcome {
  return OUTCOME_RANK[next] > OUTCOME_RANK[current] ? next : current
}

export function inferOutcome(request: string, steps: Step[], proposed: Outcome = "read"): Outcome {
  let outcome = proposed
  if (TRANSACT_WORDS.test(request)) outcome = raiseOutcome(outcome, "transact")
  for (const step of steps) {
    if (TRANSACT_WORDS.test(`${step.text} ${step.doneWhen}`)) outcome = raiseOutcome(outcome, "transact")
  }
  return outcome
}
