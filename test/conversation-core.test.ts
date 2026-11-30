import { describe, expect, it } from "vitest"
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
