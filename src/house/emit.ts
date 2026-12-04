import type { LoopEvent } from "../mission-runner.js"
import type { Mission } from "../mission-rules.js"
import type { ConversationStore } from "../store/conversation-store.js"

export type HouseEmitDeps = {
  conversation: Pick<ConversationStore, "appendMessage" | "saveMission">
  broadcast(event: LoopEvent): void
  touchActivity(): void
  persist(): void | Promise<void>
  /** The loop's current mission, read when the event arrives. */
  getMission(): Mission | null
}

/**
 * The loop's `emit` dep: record the event in the conversation, send it to the pages, persist.
 * `flush()` waits for every write it started, so a cloud request can save once at the end.
 */
export function createHouseEmit(deps: HouseEmitDeps): { emit(event: LoopEvent): void; flush(): Promise<void> } {
  const pending = new Set<Promise<unknown>>()

  function track(work: void | Promise<unknown>): void {
    if (!work) return
    const promise = Promise.resolve(work).catch(() => undefined)
    pending.add(promise)
    void promise.finally(() => pending.delete(promise))
  }

  return {
    emit(event) {
      deps.touchActivity()
      const mission = deps.getMission()
      if (event.type === "message") {
        track(deps.conversation.appendMessage(event.role, event.text, mission?.id ?? null))
      }
      if (event.type === "question") {
        track(deps.conversation.appendMessage("agent", event.question, mission?.id ?? null))
      }
      if ((event.type === "plan" || event.type === "status") && mission) {
        track(deps.conversation.saveMission(mission))
      }
      deps.broadcast(event)
      track(deps.persist())
    },
    async flush() {
      while (pending.size > 0) await Promise.all([...pending])
    },
  }
}
