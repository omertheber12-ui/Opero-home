import type { CredentialRequest } from "../vault/credential-request.js"
import type { Language, Level, Mission } from "../domain/types.js"

/**
 * Everything a HouseLoop needs to continue in a fresh process (one Vercel round per call).
 * The per-invocation guard (`working`) is not saved. Fields from older snapshots are ignored.
 */
export type LoopSnapshot = {
  v: 1
  mission: Mission | null
  pendingCredential: CredentialRequest | null
  queue: string[]
  driver: "agent" | "user"
  lastActivityMs: number
  notes: string[]
  carryNotes: string[]
  level: Level
  language: Language
  id: number
  pendingLine: string | null
  roundScheduled: boolean
}

export function emptyLoopSnapshot(language: Language, level: Level, nowMs = Date.now()): LoopSnapshot {
  return {
    v: 1, mission: null, pendingCredential: null, queue: [], driver: "agent", lastActivityMs: nowMs,
    notes: [], carryNotes: [], level, language, id: 1, pendingLine: null, roundScheduled: false,
  }
}
