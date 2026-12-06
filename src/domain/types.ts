export type Level = 1 | 2
export type Language = "en" | "he"
export type StepStatus = "pending" | "waiting" | "running" | "done" | "skipped"
export type MissionStatus = "planning" | "running" | "waiting_on_user" | "done" | "blocked" | "aborted"
export type Outcome = "read" | "navigate" | "transact"

export type Step = {
  id: string
  text: string
  site: string
  doneWhen: string
  commit: boolean
  status: StepStatus
  pause: boolean
  userPause: boolean
}

export type Mission = {
  id: string
  request: string
  end: string
  status: MissionStatus
  steps: Step[]
  level: Level
  question: string | null
  questionReason: AskReason | null
  outcome: Outcome
  /** Agent tool calls plus planner calls this mission may spend. */
  budget: number
  modelCalls: number
  startedAt: number
}

export type AskReason =
  | "secret"
  | "code"
  | "fact"
  | "commit"
  | "verify"
  | "wrong_detail"
  | "wrong_account"
  | "machine"

export type House = {
  id: string
  language: Language
  level: Level
  profileDir: string
  vaultPath: string
}
