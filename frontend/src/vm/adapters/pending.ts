import type { PendingItem } from "../types.ts"
import type { SocketStoreState } from "../socketState.ts"

function questionId(question: string): string {
  return `q-${question.slice(0, 48).replace(/\s+/g, "-")}`
}

export function pendingFromQuestion(state: SocketStoreState): PendingItem[] {
  if (!state.question || state.missionStatus !== "waiting_on_user") {
    return []
  }
  const { question, reason } = state.question
  return [
    {
      id: questionId(question),
      title: question,
      detail: reason,
      createdAt: new Date().toISOString(),
      source: "agent_question",
    },
  ]
}