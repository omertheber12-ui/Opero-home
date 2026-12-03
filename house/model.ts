import { MODEL, PLAN_EFFORT, TALK_EFFORT, XAI_CHAT_URL } from "./config.js"

export function parseModelJson(content: string): unknown {
  return JSON.parse(content.trim()) as unknown
}

export async function complete(input: { system: string; user: string; effort: typeof TALK_EFFORT | typeof PLAN_EFFORT }): Promise<unknown> {
  const key = process.env.XAI_API_KEY
  if (!key) throw new Error("XAI_API_KEY is missing")
  const response = await fetch(XAI_CHAT_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.user },
      ],
      response_format: { type: "json_object" },
      reasoning_effort: input.effort,
    }),
  })
  if (!response.ok) throw new Error(`model request failed: ${response.status}`)
  const body = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const content = body.choices?.[0]?.message?.content
  if (!content) throw new Error("model returned an empty message")
  return parseModelJson(content)
}
