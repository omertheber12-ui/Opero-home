import type { PendingItem } from "./types.ts"

export type PendingPhase = "none" | "shown" | "dismissedOnHome"

export interface PendingMachineState {
  phase: PendingPhase
  items: PendingItem[]
}

export type PendingEvent =
  | { type: "sync"; items: PendingItem[] }
  | { type: "not_now" }
  | { type: "resolve"; id: string }

export function initialPendingState(): PendingMachineState {
  return { phase: "none", items: [] }
}

export function headlineCount(items: PendingItem[]): number {
  return items.length
}

export function orbPending(phase: PendingPhase, routeIsHome: boolean): boolean {
  if (phase === "none") {
    return false
  }
  if (phase === "shown" && routeIsHome) {
    return false
  }
  return true
}

export function showNeedsCard(phase: PendingPhase, routeIsHome: boolean): boolean {
  return phase === "shown" && routeIsHome
}

export function reducePending(
  state: PendingMachineState,
  event: PendingEvent,
): PendingMachineState {
  switch (event.type) {
    case "sync": {
      const items = event.items
      if (
        items.length === state.items.length &&
        items.every(
          (item, index) =>
            item.id === state.items[index]?.id && item.title === state.items[index]?.title,
        )
      ) {
        return state
      }
      if (items.length === 0) {
        return { phase: "none", items: [] }
      }
      if (state.phase === "none") {
        return { phase: "shown", items }
      }
      if (state.phase === "dismissedOnHome" && items.length > state.items.length) {
        return { phase: "shown", items }
      }
      return { ...state, items }
    }
    case "not_now": {
      if (state.items.length === 0) {
        return initialPendingState()
      }
      return { ...state, phase: "dismissedOnHome" }
    }
    case "resolve": {
      const items = state.items.filter((item) => item.id !== event.id)
      if (items.length === 0) {
        return { phase: "none", items: [] }
      }
      return { phase: "shown", items }
    }
    default: {
      const _exhaustive: never = event
      return _exhaustive
    }
  }
}