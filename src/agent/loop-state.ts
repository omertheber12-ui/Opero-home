import type { Language, Level, Mission } from "../domain/types.js"

/**
 * Everything a HouseLoop needs to continue in a fresh process (one Vercel round per call).
 * The per-invocation guard (`working`) is not saved. Fields from older snapshots are ignored.
 */
export type LoopSnapshot = {
  v: 1
  mission: Mission | null
  driver: "agent" | "user"
  lastActivityMs: number
  notes: string[]
  level: Level
  language: Language
  id: number
  pendingLine: string | null
  roundScheduled: boolean
  /** `continues` counts continue rounds for the current mission. */
  continues: number
}

export function emptyLoopSnapshot(language: Language, level: Level, nowMs = Date.now()): LoopSnapshot {
  return {
    v: 1, mission: null, driver: "agent", lastActivityMs: nowMs,
    notes: [], level, language, id: 1, pendingLine: null, roundScheduled: false, continues: 0,
  }
}
