import { useEffect, useReducer } from "react"
import {
  headlineCount,
  initialPendingState,
  orbPending,
  reducePending,
  showNeedsCard,
} from "./pendingMachine.ts"
import { useHomeVM } from "./useHomeVM.ts"

export function usePending(routeIsHome: boolean) {
  const home = useHomeVM()
  const [machine, dispatch] = useReducer(reducePending, undefined, initialPendingState)

  const pendingKey = home.pending.map((item) => `${item.id}\0${item.title}`).join("|")

  useEffect(() => {
    dispatch({ type: "sync", items: home.pending })
  }, [pendingKey, home.pending])

  return {
    items: machine.items,
    phase: machine.phase,
    headline: headlineCount(machine.items),
    orbPending: orbPending(machine.phase, routeIsHome),
    showNeedsCard: showNeedsCard(machine.phase, routeIsHome),
    notNow: () => dispatch({ type: "not_now" }),
    resolve: (id: string) => dispatch({ type: "resolve", id }),
  }
}