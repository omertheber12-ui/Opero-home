import { useCallback, useEffect, useReducer, useRef } from "react"
import type { ComputerVM } from "../vm/types.ts"
import {
  COMPUTER_WAKE_MS,
  initialComputerMachineState,
  reduceComputerMachine,
  type ComputerMachineEvent,
} from "./computerMachine"

export function useComputerMachine(vm: ComputerVM, overlayOpen: boolean) {
  const [state, dispatch] = useReducer(
    reduceComputerMachine,
    initialComputerMachineState(),
  )
  const wakeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearWakeTimer = useCallback(() => {
    if (wakeTimer.current) {
      clearTimeout(wakeTimer.current)
      wakeTimer.current = null
    }
  }, [])

  const startWakeTimer = useCallback(() => {
    clearWakeTimer()
    wakeTimer.current = setTimeout(() => {
      dispatch({ type: "wake_timer_elapsed" })
    }, COMPUTER_WAKE_MS)
  }, [clearWakeTimer])

  const send = useCallback(
    (event: ComputerMachineEvent) => {
      dispatch(event)
      if (event.type === "overlay_open" || event.type === "give_back_ui" || event.type === "tap_island") {
        startWakeTimer()
      }
      if (event.type === "take_over") {
        clearWakeTimer()
      }
    },
    [clearWakeTimer, startWakeTimer],
  )

  useEffect(() => {
    if (!overlayOpen) {
      clearWakeTimer()
      dispatch({ type: "overlay_close" })
      return
    }
    dispatch({ type: "overlay_open" })
    startWakeTimer()
    return clearWakeTimer
  }, [overlayOpen, clearWakeTimer, startWakeTimer])

  useEffect(() => {
    dispatch({ type: "sync_controller", controller: vm.controller })
  }, [vm.controller])

  const prevPassword = useRef(vm.passwordOnScreen)
  useEffect(() => {
    if (vm.passwordOnScreen && !prevPassword.current) {
      dispatch({ type: "password_on" })
    } else if (!vm.passwordOnScreen && prevPassword.current) {
      dispatch({ type: "password_off" })
    }
    prevPassword.current = vm.passwordOnScreen
  }, [vm.passwordOnScreen])

  useEffect(() => () => clearWakeTimer(), [clearWakeTimer])

  const userDriving = vm.controller === "user"

  return {
    state,
    userDriving,
    send,
    startWakeTimer,
    clearWakeTimer,
  }
}