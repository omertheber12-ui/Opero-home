import type { HomeVM } from "../types.ts"
import { activityFromActions, type SocketStoreState } from "../socketState.ts"
import { pendingFromQuestion } from "./pending.ts"
import { selectMissionVM } from "./mission.ts"

export function connectionFromState(state: SocketStoreState): HomeVM["connection"] {
  return state.connected && state.ready ? "live" : "offline"
}

export function selectHomeVM(state: SocketStoreState): HomeVM {
  const mission = selectMissionVM(state)
  const today = activityFromActions(state.actions)
  const vm: HomeVM = {
    userName: state.userName || "You",
    connection: connectionFromState(state),
    pending: pendingFromQuestion(state),
    today,
    mission,
  }
  if (state.scheduledNext) {
    vm.next = state.scheduledNext
  }
  return vm
}