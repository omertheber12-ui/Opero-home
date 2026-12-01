import { describe, expect, it, vi } from "vitest"
import { blankMission } from "../src/domain/mission.js"
import { createHouseEmit } from "../src/house/emit.js"
import { createConversationStore } from "../src/store/conversation-store.js"

function conversation() {
  return createConversationStore({ id: "c", messages: [], missions: [], updatedAt: 0 }, async () => undefined)
}

describe("createHouseEmit", () => {
  it("emit of a message then flush leaves the message in the conversation", async () => {
    const store = conversation()
    const broadcast = vi.fn()
    const touchActivity = vi.fn()
    const mission = blankMission("m1", "x", 2)
    const { emit, flush } = createHouseEmit({
      conversation: store,
      broadcast,
      touchActivity,
      persist: () => undefined,
      getMission: () => mission,
    })
    emit({ type: "message", role: "agent", text: "I'm on it." })
    await flush()
    expect(store.snapshot().messages).toEqual([
      expect.objectContaining({ role: "agent", text: "I'm on it.", missionId: "m1" }),
    ])
    expect(broadcast).toHaveBeenCalledWith({ type: "message", role: "agent", text: "I'm on it." })
    expect(touchActivity).toHaveBeenCalledTimes(1)
  })

  it("records a question as an agent line and saves the mission on plan", async () => {
    const store = conversation()
    const mission = blankMission("m1", "x", 2)
    const { emit, flush } = createHouseEmit({
      conversation: store,
      broadcast: () => undefined,
      touchActivity: () => undefined,
      persist: () => undefined,
      getMission: () => mission,
    })
    emit({ type: "question", question: "Which one?", reason: "machine" })
    emit({ type: "plan", mission })
    await flush()
    expect(store.snapshot().messages.map((message) => message.text)).toEqual(["Which one?"])
    expect(store.snapshot().missions.map((item) => item.id)).toEqual(["m1"])
  })

  it("flush waits for a slow persist", async () => {
    let persisted = false
    const { emit, flush } = createHouseEmit({
      conversation: conversation(),
      broadcast: () => undefined,
      touchActivity: () => undefined,
      persist: () =>
        new Promise<void>((resolve) =>
          setTimeout(() => {
            persisted = true
            resolve()
          }, 20),
        ),
      getMission: () => null,
    })
    emit({ type: "driver", driver: "user" })
    expect(persisted).toBe(false)
    await flush()
    expect(persisted).toBe(true)
  })
})
