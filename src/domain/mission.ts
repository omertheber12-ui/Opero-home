import type { Level, Mission } from "./types.js"

export function blankMission(id: string, request: string, level: Level, startedAt = Date.now()): Mission {
  return {
    id,
    request,
    end: "",
    status: "planning",
    steps: [],
    level,
    question: null,
    questionReason: null,
    outcome: "read",
    startedAt,
  }
}

export function canStart(active: Mission | null): boolean {
  return (
    active === null ||
    active.status === "done" ||
    active.status === "blocked" ||
    active.status === "aborted"
  )
}

export function isLiveMission(active: Mission | null): boolean {
  return (
    active !== null &&
    (active.status === "planning" ||
      active.status === "running" ||
      active.status === "waiting_on_user")
  )
}

export function withAborted(mission: Mission): Mission {
  return {
    ...mission,
    status: "aborted",
    question: null,
    questionReason: null,
  }
}
