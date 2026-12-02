import type { ComputerVM, MissionVM } from "../types.ts"
import type { SocketStoreState } from "../socketState.ts"
import { selectMissionVM } from "./mission.ts"

const FALLBACK_MISSION: MissionVM = {
  id: "idle",
  title: "",
  goal: "",
  steps: [],
  currentIndex: 0,
  status: "done",
}

function streamFromScreen(state: SocketStoreState): {
  streamSrc?: string
  streamState: ComputerVM["streamState"]
} {
  if (!state.screen?.image) {
    return { streamState: state.connected ? "connecting" : "lost" }
  }
  return {
    streamSrc: `data:image/jpeg;base64,${state.screen.image}`,
    streamState: "live",
  }
}

export function selectComputerVM(state: SocketStoreState): ComputerVM {
  const mission = selectMissionVM(state) ?? FALLBACK_MISSION
  const { streamSrc, streamState } = streamFromScreen(state)
  const passwordOnScreen = state.credentialRequest !== null
  return {
    controller: state.driver === "user" ? "user" : "opero",
    passwordOnScreen,
    streamSrc,
    streamState,
    mission,
  }
}