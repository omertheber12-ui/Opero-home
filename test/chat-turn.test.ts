import { describe, expect, it } from "vitest"
import { decisionFrom, liveChat, scriptedChat } from "../src/agent/chat-turn.js"
import { CHAT_PROMPT } from "../src/config.js"

describe("chat turn", () => {
  it("the script browses, then speaks a done report and finishes", async () => {
    expect(await scriptedChat({ thread: [{ role: "user", text: "Look" }], report: null, notice: null })).toEqual({
      action: "browse", task: "Look", text: "",
    })
    expect(await scriptedChat({
      thread: [{ role: "user", text: "Look" }],
      report: { status: "done", message: "Example" },
      notice: null,
    })).toEqual({ action: "speak", text: "Example", finish: true })
  })

  it("a blocked report is spoken and the mission is not finished", async () => {
    expect(await scriptedChat({
      thread: [{ role: "user", text: "Look" }],
      report: { status: "blocked", blocker: "country", message: "open in selected countries only" },
      notice: null,
    })).toEqual({ action: "speak", text: "open in selected countries only", finish: false })
  })

  it("a browse tool is the decision, and finish is speech with the flag", () => {
    expect(decisionFrom({
      content: "I'll look.",
      toolCalls: [{ id: "1", name: "browse", arguments: JSON.stringify({ task: "Open the claims page" }) }],
    })).toEqual({ action: "browse", task: "Open the claims page", text: "I'll look." })
    expect(decisionFrom({
      content: "It is approved.",
      toolCalls: [{ id: "2", name: "finish", arguments: "{}" }],
    })).toEqual({ action: "speak", text: "It is approved.", finish: true })
    expect(decisionFrom({
      content: "Trying from Israel.",
      toolCalls: [{ id: "3", name: "browse", arguments: JSON.stringify({ task: "Check Shufersal", country: "il" }) }],
    })).toEqual({ action: "browse", task: "Check Shufersal", text: "Trying from Israel.", country: "IL" })
  })

  it("the live call sends the thread and the report and does not send a photo", async () => {
    let seen: unknown
    const decision = await liveChat(
      {
        thread: [{ role: "user", text: "What is the claim status?" }],
        report: { status: "done", message: "Approved" },
        notice: null,
      },
      async (input) => {
        seen = input
        return { content: "Your claim is approved.", toolCalls: [{ id: "f", name: "finish", arguments: "{}" }] }
      },
    )
    expect(decision).toEqual({ action: "speak", text: "Your claim is approved.", finish: true })
    const messages = (seen as { messages: Array<{ role: string; content: string }> }).messages
    expect(messages[0]).toEqual({ role: "system", content: CHAT_PROMPT })
    expect(messages.some((message) => message.content.includes("Approved"))).toBe(true)
    const blocked = await liveChat(
      {
        thread: [{ role: "user", text: "Check delivery" }],
        report: { status: "blocked", blocker: "country", ended: "budget", message: "open in selected countries only" },
        notice: null,
      },
      async (input) => {
        seen = input
        return { content: "The site is country limited.", toolCalls: [] }
      },
    )
    expect(blocked).toEqual({ action: "speak", text: "The site is country limited.", finish: false })
    const report = (seen as { messages: Array<{ content: string }> }).messages.at(-1)?.content ?? ""
    expect(report).toContain("blocker: country")
    expect(report).toContain("open in selected countries only")
    expect(JSON.stringify(seen)).not.toContain("image")
  })
})
