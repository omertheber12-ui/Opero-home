import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  COMPUTER_WAKE_MS,
  initialComputerMachineState,
  reduceComputerMachine,
  shouldIdleFadeControls,
} from "./computerMachine"

describe("computerMachine §9.2 timers", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("open expands island and wakes controls, then collapses after 3s", () => {
    let state = initialComputerMachineState()
    state = reduceComputerMachine(state, { type: "overlay_open" })
    expect(state.islandExpanded).toBe(true)
    expect(state.controlsAwake).toBe(true)

    vi.advanceTimersByTime(COMPUTER_WAKE_MS - 1)
    state = reduceComputerMachine(state, { type: "wake_timer_elapsed" })
    expect(state.islandExpanded).toBe(false)
    expect(state.controlsAwake).toBe(false)
  })

  it("give back uses the same 3s awaken window", () => {
    let state = initialComputerMachineState()
    state = reduceComputerMachine(state, { type: "take_over" })
    expect(state.islandExpanded).toBe(false)
    state = reduceComputerMachine(state, { type: "give_back_ui" })
    expect(state.islandExpanded).toBe(true)
    expect(state.controlsAwake).toBe(true)
    state = reduceComputerMachine(state, { type: "wake_timer_elapsed" })
    expect(state.islandExpanded).toBe(false)
    expect(state.controlsAwake).toBe(false)
  })

  it("tap screen wakes controls only and leaves island collapsed", () => {
    let state = initialComputerMachineState()
    state = reduceComputerMachine(state, { type: "wake_timer_elapsed" })
    expect(state.islandExpanded).toBe(false)
    state = reduceComputerMachine(state, { type: "tap_screen" })
    expect(state.controlsAwake).toBe(true)
    expect(state.islandExpanded).toBe(false)
  })

  it("take over clears expansion and keeps controls awake", () => {
    let state = initialComputerMachineState()
    state = reduceComputerMachine(state, { type: "overlay_open" })
    state = reduceComputerMachine(state, { type: "take_over" })
    expect(state.islandExpanded).toBe(false)
    expect(state.controlsAwake).toBe(true)
    expect(state.handoverSpin).toBe(true)
    state = reduceComputerMachine(state, { type: "wake_timer_elapsed" })
    expect(state.controlsAwake).toBe(true)
  })

  it("password mode closes plan and restores it after", () => {
    let state = initialComputerMachineState()
    state = reduceComputerMachine(state, { type: "toggle_plan" })
    expect(state.planOpen).toBe(true)
    state = reduceComputerMachine(state, { type: "password_on" })
    expect(state.planOpen).toBe(false)
    expect(state.signinReturnPlanOpen).toBe(true)
    state = reduceComputerMachine(state, { type: "password_off" })
    expect(state.planOpen).toBe(true)
  })
})

describe("shouldIdleFadeControls", () => {
  it("fades only in watch with asleep controls", () => {
    expect(
      shouldIdleFadeControls({
        passwordOnScreen: false,
        planOpen: false,
        userDriving: false,
        controlsAwake: false,
      }),
    ).toBe(true)
    expect(
      shouldIdleFadeControls({
        passwordOnScreen: false,
        planOpen: false,
        userDriving: false,
        controlsAwake: true,
      }),
    ).toBe(false)
  })

  it("never fades in plan, control, or signin", () => {
    expect(
      shouldIdleFadeControls({
        passwordOnScreen: true,
        planOpen: false,
        userDriving: false,
        controlsAwake: false,
      }),
    ).toBe(false)
    expect(
      shouldIdleFadeControls({
        passwordOnScreen: false,
        planOpen: true,
        userDriving: false,
        controlsAwake: false,
      }),
    ).toBe(false)
    expect(
      shouldIdleFadeControls({
        passwordOnScreen: false,
        planOpen: false,
        userDriving: true,
        controlsAwake: false,
      }),
    ).toBe(false)
  })
})