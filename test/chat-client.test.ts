import { afterEach, describe, expect, it } from "vitest"
import { MISSING_GROK_KEY_SHORT, MODEL_REQUEST_FAILED, XAI_CHAT_URL } from "../src/config.js"
import { complete, completeWithTools } from "../src/model/chat-client.js"

const previousKey = process.env.XAI_API_KEY

afterEach(() => {
  if (previousKey === undefined) delete process.env.XAI_API_KEY
  else process.env.XAI_API_KEY = previousKey
})

describe("xAI chat client", () => {
  it("parses a JSON completion", async () => {
    process.env.XAI_API_KEY = "test-key"
    const parsed = await complete({
      model: "grok-4.7",
      messages: [{ role: "user", content: "hi" }],
      reasoningEffort: "low",
      fetchImpl: async () => Response.json({ choices: [{ message: { content: "{\"ok\":true}" } }] }),
    })
    expect(parsed).toEqual({ ok: true })
  })

  it("returns tool calls and does not send the key in the body", async () => {
    process.env.XAI_API_KEY = "test-key"
    let url = ""
    let body = ""
    let authorization = ""
    const turn = await completeWithTools({
      model: "grok-4.7",
      messages: [{ role: "user", content: "Look at the page" }],
      tools: [{ name: "report", description: "Finish", parameters: { type: "object", properties: {} } }],
      fetchImpl: async (input, init) => {
        url = String(input)
        body = String(init?.body ?? "")
        const headers = new Headers(init?.headers)
        authorization = headers.get("authorization") ?? ""
        return Response.json({
          choices: [{
            message: {
              content: "",
              tool_calls: [{ id: "c1", type: "function", function: { name: "report", arguments: "{\"status\":\"done\",\"message\":\"ok\"}" } }],
            },
          }],
        })
      },
    })
    expect(url).toBe(XAI_CHAT_URL)
    expect(authorization).toBe("Bearer test-key")
    expect(body).not.toContain("test-key")
    expect(JSON.parse(body).tools[0].function.name).toBe("report")
    expect(turn.toolCalls).toEqual([{ id: "c1", name: "report", arguments: "{\"status\":\"done\",\"message\":\"ok\"}" }])
  })

  it("fails with the missing-key text and does not call xAI", async () => {
    delete process.env.XAI_API_KEY
    let called = false
    await expect(completeWithTools({
      model: "grok-4.7",
      messages: [{ role: "user", content: "hi" }],
      tools: [],
      fetchImpl: async () => {
        called = true
        return Response.json({})
      },
    })).rejects.toThrow(MISSING_GROK_KEY_SHORT)
    expect(called).toBe(false)
  })

  it("fails a bad response without putting the body in the error", async () => {
    process.env.XAI_API_KEY = "test-key"
    await expect(completeWithTools({
      model: "grok-4.7",
      messages: [{ role: "user", content: "hi" }],
      tools: [],
      fetchImpl: async () => new Response("secret-body", { status: 500 }),
    })).rejects.toThrow(MODEL_REQUEST_FAILED)
  })
})
