import type { FrozenPlan, Step } from "../shared/types.js"

export function freezePlan(plan: FrozenPlan): FrozenPlan {
  return { end: plan.end, steps: plan.steps.map((step: Step) => ({ ...step })) }
}
