import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { transcript } from "../vault/vault.js"

export type TraceEvent = {
  at: number
  missionId: string
  /** `act` is one browser step inside `run()`. `extract` is the round's read. */
  kind: "act" | "extract" | "completion" | "ask"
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
  if (kind === "act" || kind === "extract") {
    if (detail.error || detail.status === "blocked") return "site"
    if (detail.success === false || detail.status === "need_person") return "reasoning"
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