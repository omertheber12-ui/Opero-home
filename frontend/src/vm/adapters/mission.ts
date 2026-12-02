import type { MissionStep, MissionVM } from "../types.ts"
import type { PlanMission, SocketStoreState, WorkStatusPayload } from "../socketState.ts"

function mapStepStatus(status: string): MissionStep["status"] {
  if (status === "done") return "done"
  if (status === "running" || status === "current") return "current"
  return "todo"
}

function mapMissionStatus(
  status: string,
): MissionVM["status"] {
  if (status === "waiting_on_user") return "waiting"
  if (status === "blocked" || status === "aborted") return "failed"
  if (status === "done") return "done"
  return "running"
}

function stepIndex(steps: MissionStep[]): number {
  const current = steps.findIndex((step) => step.status !== "done")
  return current < 0 ? Math.max(0, steps.length - 1) : current
}

export function missionFromPlan(
  plan: PlanMission,
  missionStatus: string,
  work: WorkStatusPayload | null,
): MissionVM {
  const steps: MissionStep[] = (plan.steps ?? []).map((step) => ({
    text: step.text,
    status: mapStepStatus(step.status),
  }))
  const status = mapMissionStatus(plan.status ?? missionStatus)
  const hint = work?.stepHint?.trim()
  const title = hint || plan.end || "Mission"
  return {
    id: work?.missionId ?? "mission",
    title,
    summary: work?.detail || undefined,
    goal: plan.end,
    steps,
    currentIndex: stepIndex(steps),
    status,
    host: undefined,
  }
}

export function selectMissionVM(state: SocketStoreState): MissionVM | undefined {
  if (!state.plan) return undefined
  return missionFromPlan(state.plan, state.missionStatus, state.workStatus)
}