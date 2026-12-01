import { describe, expect, it } from "vitest"
import { blankMission } from "../src/domain/mission.js"
import { createConversationStore, type ConversationSnapshot } from "../src/store/conversation-store.js"

describe("createConversationStore", () => {
  it("calls save with the updated snapshot on appendMessage", async () => {
    const saves: ConversationSnapshot[] = []
    const store = createConversationStore(
      { id: "conversation_house", messages: [], missions: [], updatedAt: 0 },
      async (snapshot) => {
        saves.push(structuredClone(snapshot))
      },
    )
    await store.appendMessage("user", "hello", "m1")
    expect(saves).toHaveLength(1)
    expect(saves[0]!.id).toBe("conversation_house")
    expect(saves[0]!.messages).toEqual([
      expect.objectContaining({ id: "msg1", role: "user", text: "hello", missionId: "m1" }),
    ])
    expect(saves[0]!.updatedAt).toBeGreaterThan(0)
    expect(store.snapshot().messages.map((message) => message.text)).toEqual(["hello"])
  })
})

describe("createConversationStore saves", () => {
  it("gives overlapping appends distinct ids, and the last save holds both", async () => {
    const saves: ConversationSnapshot[] = []
    const store = createConversationStore(
      { id: "c", messages: [], missions: [], updatedAt: 0 },
      async (snapshot) => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        saves.push(snapshot)
      },
    )
    const [first, second] = await Promise.all([
      store.appendMessage("user", "one"),
      store.appendMessage("agent", "two"),
    ])
    expect(first.id).not.toBe(second.id)
    expect(saves).toHaveLength(2)
    expect(saves.at(-1)!.messages.map((message) => message.id)).toEqual([first.id, second.id])
    expect(saves[0]!.messages).toHaveLength(1)
  })

  it("saveMission inserts a new mission, then replaces it by id", async () => {
    const saves: ConversationSnapshot[] = []
    const store = createConversationStore(
      { id: "c", messages: [], missions: [], updatedAt: 0 },
      async (snapshot) => {
        saves.push(snapshot)
      },
    )
    const mission = blankMission("m1", "first", 2)
    await store.saveMission(mission)
    await store.saveMission({ ...mission, request: "changed" })
    expect(store.snapshot().missions).toHaveLength(1)
    expect(store.snapshot().missions[0]!.request).toBe("changed")
    expect(saves[0]!.missions[0]!.request).toBe("first")
    expect(saves[1]!.missions[0]!.request).toBe("changed")
  })

  it("does not share the input snapshot", async () => {
    const input: ConversationSnapshot = { id: "c", messages: [], missions: [], updatedAt: 0 }
    const store = createConversationStore(input, async () => undefined)
    await store.appendMessage("user", "hi")
    expect(input.messages).toHaveLength(0)
  })
})
