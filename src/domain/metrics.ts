import { failureClass, type TraceEvent } from "./trace.js"

export type FailureKind = "site" | "reasoning"

export type MissionMetrics = {
  completed: boolean
  userInterventions: number
  agentRuns: number
  agentSteps: number
  latencyHints: number
  modelCalls: number
  failures: Array<{ kind: FailureKind; detail: string }>
}

export function metricsFromTrace(lines: TraceEvent[]): MissionMetrics {
  const failures: MissionMetrics["failures"] = []
  for (const line of lines) {
    const kind = failureClass(line.kind, line.detail)
    if (!kind) continue
    const detail = line.detail.question ?? line.detail.error ?? line.detail.step ?? line.kind
    failures.push({ kind, detail: String(detail) })
  }
  const agentSteps = lines.filter((line) => line.kind === "agent_step").length
  const plannerCalls = lines.filter((line) => line.kind === "plan" || line.kind === "verdict").length
  return {
    completed: lines.some((line) => line.kind === "completion"),
    userInterventions: lines.filter((line) => line.kind === "ask").length,
    agentRuns: lines.filter((line) => line.kind === "agent_result").length,
    agentSteps,
    latencyHints: lines.length > 1 ? lines[lines.length - 1]!.at - lines[0]!.at : 0,
    modelCalls: plannerCalls + agentSteps,
    failures,
  }
}
