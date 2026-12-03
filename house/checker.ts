import type { Fact, FrozenPlan, StepRow } from "../shared/types.js"

function contains(page: string, needle: string): boolean {
  return page.toLowerCase().includes(needle.toLowerCase())
}

export function checkRun(plan: FrozenPlan, log: StepRow[]): { ok: true; evidence: string } | { ok: false; reason: "mismatch" | "no-evidence" } {
  for (const step of plan.steps) {
    const row = log.find((item) => item.stepId === step.id && item.tool === "extract")
    if (!row) return { ok: false, reason: "mismatch" }
    if (!contains(row.pageText, step.doneWhen)) return { ok: false, reason: "no-evidence" }
  }
  const endRow = [...log].reverse().find((row) => row.tool === "extract" && contains(row.pageText, plan.end))
  if (!endRow) return { ok: false, reason: "no-evidence" }
  return { ok: true, evidence: plan.end }
}

export function factFromPass(plan: FrozenPlan, evidence: string, at: number): Fact {
  return { at, end: plan.end, evidence }
}
