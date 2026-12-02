/** PDF §9.2 — pure UI state for the computer overlay. */

export const COMPUTER_WAKE_MS = 3_000

export type ComputerMachineState = {
  planOpen: boolean
  islandExpanded: boolean
  controlsAwake: boolean
  closeConfirm: boolean
  handoverSpin: boolean
  signinReturnPlanOpen: boolean | null
  /** Take over / user control — idle collapse timer does not apply. */
  awakeLocked: boolean
}

export type ComputerMachineEvent =
  | { type: "overlay_open" }
  | { type: "overlay_close" }
  | { type: "give_back_ui" }
  | { type: "wake_timer_elapsed" }
  | { type: "tap_screen" }
  | { type: "tap_island" }
  | { type: "take_over" }
  | { type: "toggle_plan" }
  | { type: "close_plan" }
  | { type: "request_close"; userDriving: boolean }
  | { type: "confirm_close" }
  | { type: "dismiss_close_confirm" }
  | { type: "password_on" }
  | { type: "password_off" }
  | { type: "sync_controller"; controller: "opero" | "user" }

export function initialComputerMachineState(): ComputerMachineState {
  return {
    planOpen: false,
    islandExpanded: false,
    controlsAwake: false,
    closeConfirm: false,
    handoverSpin: false,
    signinReturnPlanOpen: null,
    awakeLocked: false,
  }
}

function awakenExpanded(state: ComputerMachineState): ComputerMachineState {
  return {
    ...state,
    islandExpanded: true,
    controlsAwake: true,
  }
}

export function reduceComputerMachine(
  state: ComputerMachineState,
  event: ComputerMachineEvent,
): ComputerMachineState {
  switch (event.type) {
    case "overlay_open":
    case "give_back_ui":
      return awakenExpanded({
        ...state,
        planOpen: false,
        closeConfirm: false,
        handoverSpin: false,
        awakeLocked: false,
      })
    case "overlay_close":
      return initialComputerMachineState()
    case "wake_timer_elapsed":
      if (state.awakeLocked || state.planOpen) return state
      return { ...state, islandExpanded: false, controlsAwake: false }
    case "tap_screen":
      if (state.planOpen) return state
      return { ...state, controlsAwake: true }
    case "tap_island":
      return awakenExpanded(state)
    case "take_over":
      return {
        ...state,
        planOpen: false,
        islandExpanded: false,
        controlsAwake: true,
        handoverSpin: true,
        closeConfirm: false,
        awakeLocked: true,
      }
    case "toggle_plan":
      return { ...state, planOpen: !state.planOpen }
    case "close_plan":
      return { ...state, planOpen: false }
    case "request_close":
      if (event.userDriving) {
        return { ...state, closeConfirm: true }
      }
      return state
    case "confirm_close":
      return { ...initialComputerMachineState() }
    case "dismiss_close_confirm":
      return { ...state, closeConfirm: false }
    case "password_on":
      return {
        ...state,
        signinReturnPlanOpen: state.planOpen,
        planOpen: false,
      }
    case "password_off": {
      const restore = state.signinReturnPlanOpen
      return {
        ...state,
        planOpen: restore ?? state.planOpen,
        signinReturnPlanOpen: null,
      }
    }
    case "sync_controller":
      if (event.controller === "user") {
        return {
          ...state,
          planOpen: false,
          islandExpanded: false,
          controlsAwake: true,
          handoverSpin: false,
          awakeLocked: true,
        }
      }
      return { ...state, awakeLocked: false }
    default: {
      const _exhaustive: never = event
      return _exhaustive
    }
  }
}

export function shouldIdleFadeControls(input: {
  passwordOnScreen: boolean
  planOpen: boolean
  userDriving: boolean
  controlsAwake: boolean
}): boolean {
  if (input.passwordOnScreen) return false
  if (input.planOpen) return false
  if (input.userDriving) return false
  return !input.controlsAwake
}

export function isEmptyMission(mission: {
  id: string
  title: string
  steps: unknown[]
  status: string
}): boolean {
  if (mission.id === "idle") return true
  return (
    mission.status === "done" &&
    mission.title === "" &&
    mission.steps.length === 0
  )
}