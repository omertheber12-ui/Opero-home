import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { transcript } from "../vault/vault.js"

export type TraceEvent = {
  at: number
  missionId: string
  /** `agent_step` is one Stagehand tool call; `agent_result` is the end of one agent run. */
  kind: "plan" | "verdict" | "agent_step" | "agent_result" | "completion" | "ask"
  class?: "site" | "reasoning"
  detail: Record<string, unknown>
}

/** Site is a machine or code ask, or an agent run that threw. Reasoning is any other ask or an unfinished run. */
export function failureClass(
  kind: TraceEvent["kind"],
  detail: Record<string, unknown>,
): "site" | "reasoning" | null {
  if (kind === "ask") {
    const reason = String(detail.reason ?? "")
    return reason === "machine" || reason === "code" ? "site" : "reasoning"
  }
  if (kind === "agent_result") {
    if (detail.error) return "site"
    if (detail.success === false || detail.completed === false) return "reasoning"
  }
  return null
}

export type TraceWriter = {
  append(event: TraceEvent, secrets?: string[]): Promise<void>
}

export function createTraceWriter(dataDir: string): TraceWriter {
  return {
    async append(event, secrets = []) {
      const dir = join(dataDir, "traces")
      await mkdir(dir, { recursive: true })
      const failure = failureClass(event.kind, event.detail)
      const safe = {
        ...event,
        ...(failure ? { class: failure } : {}),
        detail: redactDetail(event.detail, secrets),
      }
      await appendFile(join(dir, `${event.missionId}.jsonl`), `${JSON.stringify(safe)}\n`)
    },
  }
}

export function redactDetail(detail: Record<string, unknown>, secrets: string[]): Record<string, unknown> {
  const raw = JSON.stringify(detail)
  const cleaned = transcript([raw], secrets)
  try {
    return JSON.parse(cleaned) as Record<string, unknown>
  } catch {
    return { redacted: cleaned }
  }
}

export function summarizeTrace(lines: TraceEvent[]): {
  agentSteps: number
  agentRuns: number
  asks: number
  completions: number
} {
  return {
    agentSteps: lines.filter((line) => line.kind === "agent_step").length,
    agentRuns: lines.filter((line) => line.kind === "agent_result").length,
    asks: lines.filter((line) => line.kind === "ask").length,
    completions: lines.filter((line) => line.kind === "completion").length,
  }
}
