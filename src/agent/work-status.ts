export type WorkPhase = "planning" | "browsing" | "challenge" | "waiting" | "done" | "blocked"

export type WorkStatus = {
  missionId: string
  phase: WorkPhase
  stepHint: string
  lastAction: string
  challenge: boolean
  updatedAt: number
  detail: string
  stagnantActions?: number
  failedOpen?: boolean
  siteError?: boolean
  budgetUsed?: boolean
}

export type StatusBoard = {
  set(status: WorkStatus): void
  get(): WorkStatus | null
}

export function createStatusBoard(initial: WorkStatus | null = null): StatusBoard {
  let current: WorkStatus | null = initial
  return {
    set(status) {
      current = status
    },
    get() {
      return current
    },
  }
}
