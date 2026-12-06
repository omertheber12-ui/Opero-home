import type { ChatReport } from "./chat-turn.js"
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
  /** A browse the last call deferred. The next call runs it before asking the chat again. */
  pendingTask: string | null
  /** Country for the deferred browse. Null when that browse does not change the exit. */
  pendingCountry: string | null
  report: ChatReport | null
  /** True when `report` has not been given to the chat yet. */
  reportFresh: boolean
  notice: string | null
  roundScheduled: boolean
  /** How many browse calls this mission has already run. */
  continues: number
  /** Proxy country of the open session. Empty means the session has no proxy. */
  exitCountry: string
  /** True after this mission has reopened the browser through one new exit. */
  exitChanged: boolean
  /** The task string of the last browse that ran. */
  lastTask: string
  /** True after the house refused one repeat and is waiting for a different decision. */
  repeatRefused: boolean
  /** True while a captcha or bot wall is waiting for the person. */
  holdForPerson: boolean
  /** True when one browse may still use a saved sign-in placeholder. */
  signInBrowse: boolean
}

export function emptyLoopSnapshot(language: Language, level: Level, nowMs = Date.now()): LoopSnapshot {
  return {
    v: 1, mission: null, driver: "agent", lastActivityMs: nowMs,
    notes: [], level, language, id: 1,       pendingLine: null, pendingTask: null, pendingCountry: null, report: null, reportFresh: false, notice: null,
      roundScheduled: false, continues: 0, exitCountry: "", exitChanged: false, lastTask: "",
      repeatRefused: false, holdForPerson: false, signInBrowse: false,
  }
}
