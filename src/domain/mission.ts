import { AGENT_MAX_STEPS } from "../config.js"
import type { Level, Mission, Outcome, Step } from "./types.js"

export function blankMission(id: string, request: string, level: Level, startedAt = Date.now()): Mission {
  return {
    id,
    request,
    end: "",
    status: "planning",
    steps: [],
    level,
    question: null,
    questionReason: null,
    outcome: "read",
    budget: AGENT_MAX_STEPS,
    modelCalls: 0,
    startedAt,
  }
}

export function canStart(active: Mission | null): boolean {
  return (
    active === null ||
    active.status === "done" ||
    active.status === "blocked" ||
    active.status === "aborted"
  )
}

export function isLiveMission(active: Mission | null): boolean {
  return (
    active !== null &&
    (active.status === "planning" ||
      active.status === "running" ||
      active.status === "waiting_on_user")
  )
}

export function withAborted(mission: Mission): Mission {
  return {
    ...mission,
    status: "aborted",
    question: null,
    questionReason: null,
  }
}

/** Planner calls already spent stay counted; each step adds one full agent run. */
export function withPlan(mission: Mission, end: string, steps: Step[], outcome?: Outcome): Mission {
  if (mission.end !== "" && end !== mission.end) return mission
  const kept = new Map(mission.steps.map((step) => [step.id, step]))
  return {
    ...mission,
    end: mission.end === "" ? end : mission.end,
    status: "running",
    outcome: outcome ?? mission.outcome,
    budget: mission.modelCalls + steps.length * AGENT_MAX_STEPS,
    steps: steps.map((step) => {
      const previous = kept.get(step.id)
      return previous?.userPause ? { ...step, pause: true, userPause: true } : step
    }),
  }
}

export function userEditsEnd(mission: Mission, end: string): Mission {
  return { ...mission, end }
}

export function stepsAreClear(steps: Step[]): boolean {
  return steps.length > 0 && steps.every((step) => step.site.trim() !== "" && step.text.trim() !== "" && step.doneWhen.trim() !== "")
}
