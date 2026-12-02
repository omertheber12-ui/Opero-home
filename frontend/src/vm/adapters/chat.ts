import type { ChatLineVM, ChatVM } from "../types.ts"
import type { SocketStoreState } from "../socketState.ts"
import { connectionFromState } from "./home.ts"
import { pendingFromQuestion } from "./pending.ts"
import { selectMissionVM } from "./mission.ts"

function linesFromThread(state: SocketStoreState): ChatLineVM[] {
  return state.thread.map((line, index) => ({
    id: `line-${index}`,
    role: line.role,
    text: line.text,
  }))
}

function missionShowsStrip(missionStatus: string): boolean {
  return (
    missionStatus === "planning" ||
    missionStatus === "running" ||
    missionStatus === "waiting_on_user"
  )
}

export function selectChatVM(state: SocketStoreState): ChatVM {
  const mission = selectMissionVM(state)
  const lines = linesFromThread(state)
  const thinking = Boolean(state.thinkingText)
  if (thinking && lines.length > 0) {
    const last = lines[lines.length - 1]!
    if (last.role === "agent") {
      lines[lines.length - 1] = { ...last, thinking: true }
    }
  }
  return {
    connection: connectionFromState(state),
    lines,
    thinking,
    thinkingText: state.thinkingText ?? undefined,
    credentialActive: state.credentialRequest !== null,
    mission,
    showStatusStrip: missionShowsStrip(state.missionStatus),
    pending: pendingFromQuestion(state),
  }
}