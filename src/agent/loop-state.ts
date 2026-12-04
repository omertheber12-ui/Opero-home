import type { CredentialRequest } from "../vault/credential-request.js"
import type { RecentResult } from "../mission-rules.js"
import type { AgentAction, Language, Level, Mission } from "../mission-rules.js"

/**
 * Everything a HouseLoop needs to continue in a fresh process (one Vercel round per call).
 * Per-invocation guards (`working`, `reviewing`, `clickInFlight`) are not saved.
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
  replans: number
  badQuotes: number
  emptyPageWaits: number
  previousAction: AgentAction | null
  previousUrl: string
  recent: AgentAction[]
  recentResults: RecentResult[]
  beforeControls: string
  actionErrors: number
  challengeAttempts: number
  id: number
  lastSnapshotId: string
  lastTitle: string
  lastHeadings: string[]
  pendingLine: string | null
  roundScheduled: boolean
}

export function emptyLoopSnapshot(language: Language, level: Level, nowMs = Date.now()): LoopSnapshot {
  return {
    v: 1, mission: null, pendingCredential: null, queue: [], driver: "agent", lastActivityMs: nowMs,
    notes: [], carryNotes: [], level, language, replans: 0, badQuotes: 0, emptyPageWaits: 0,
    previousAction: null, previousUrl: "", recent: [], recentResults: [], beforeControls: "",
    actionErrors: 0, challengeAttempts: 0, id: 1, lastSnapshotId: "", lastTitle: "", lastHeadings: [],
    pendingLine: null, roundScheduled: false,
  }
}
