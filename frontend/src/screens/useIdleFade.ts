import { useMemo } from "react"
import { shouldIdleFadeControls } from "./computerMachine"

export function useIdleFade(input: {
  passwordOnScreen: boolean
  planOpen: boolean
  userDriving: boolean
  controlsAwake: boolean
}): boolean {
  return useMemo(() => shouldIdleFadeControls(input), [
    input.passwordOnScreen,
    input.planOpen,
    input.userDriving,
    input.controlsAwake,
  ])
}