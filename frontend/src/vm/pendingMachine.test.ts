import { describe, expect, it } from "vitest"
import {
  headlineCount,
  initialPendingState,
  orbPending,
  reducePending,
  showNeedsCard,
} from "./pendingMachine.ts"
import { homeFixture } from "./fixtures.ts"

describe("pendingMachine §9.1", () => {
  const items = homeFixture.pending

  it("starts at none with no orb and no card on home", () => {
    const state = initialPendingState()
    expect(state.phase).toBe("none")
    expect(orbPending(state.phase, true)).toBe(false)
    expect(showNeedsCard(state.phase, true)).toBe(false)
  })

  it("item arrival moves to shown: card on home, orb off on home", () => {
    const state = reducePending(initialPendingState(), {
      type: "sync",
      items,
    })
    expect(state.phase).toBe("shown")
    expect(showNeedsCard(state.phase, true)).toBe(true)
    expect(orbPending(state.phase, true)).toBe(false)
    expect(orbPending(state.phase, false)).toBe(true)
  })

  it("Not now on home dismisses the card but keeps orb on everywhere", () => {
    const shown = reducePending(initialPendingState(), { type: "sync", items })
    const dismissed = reducePending(shown, { type: "not_now" })
    expect(dismissed.phase).toBe("dismissedOnHome")
    expect(showNeedsCard(dismissed.phase, true)).toBe(false)
    expect(orbPending(dismissed.phase, true)).toBe(true)
    expect(orbPending(dismissed.phase, false)).toBe(true)
  })

  it("resolve clears to none when the queue is empty", () => {
    const shown = reducePending(initialPendingState(), { type: "sync", items })
    const cleared = reducePending(shown, { type: "resolve", id: items[0]!.id })
    expect(cleared.phase).toBe("none")
    expect(cleared.items).toHaveLength(0)
  })

  it("a new item after Not now restores shown and the home card", () => {
    const shown = reducePending(initialPendingState(), { type: "sync", items })
    const dismissed = reducePending(shown, { type: "not_now" })
    const newer = [
      ...items,
      {
        id: "p2",
        title: "House OK: renew lease",
        detail: "Confirm before Friday.",
        createdAt: "2026-12-02T18:00:00+02:00",
        source: "house_ok" as const,
      },
    ]
    const restored = reducePending(dismissed, { type: "sync", items: newer })
    expect(restored.phase).toBe("shown")
    expect(showNeedsCard(restored.phase, true)).toBe(true)
    expect(orbPending(restored.phase, true)).toBe(false)
  })

  it("headlineCount counts all pending items", () => {
    expect(headlineCount(items)).toBe(1)
    expect(headlineCount([])).toBe(0)
  })
})