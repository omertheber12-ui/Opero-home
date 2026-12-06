import { CHAT_PROMPT, OPERO_CHAT_MODEL, THREAD_RECENT } from "../config.js"
import { completeWithTools, type ChatMessage, type ModelTurn, type ToolSpec } from "../model/chat-client.js"

export type ThreadLine = { role: "user" | "agent"; text: string }

export type ChatReport = {
  status: string
  message: string
  blocker?: "country" | "captcha" | "bot" | "sign_in" | "other"
  ended?: "budget" | "timeout"
}

export type ConsultInput = {
  thread: ThreadLine[]
  report: ChatReport | null
  notice: string | null
}

export type ChatDecision =
  | { action: "speak"; text: string; finish: boolean }
  | { action: "browse"; task: string; text: string; country?: string }

export type Consult = (input: ConsultInput) => Promise<ChatDecision>

const BROWSE_TOOL: ToolSpec = {
  name: "browse",
  description: "Send the browser agent to do one task. The result is a report, not something to paste into the chat. country is an ISO code, and only after a country wall.",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: { task: { type: "string" }, country: { type: "string" } },
    required: ["task"],
  },
}

const FINISH_TOOL: ToolSpec = {
  name: "finish",
  description: "Mark the mission done. Writes no chat line. Say the result in your message.",
  parameters: { type: "object", additionalProperties: false, properties: {} },
}

/** Fake and tests. Browses until the report is done, then speaks that report and finishes. */
export const scriptedChat: Consult = async (input) => {
  const task = [...input.thread].reverse().find((line) => line.role === "user")?.text ?? ""
  if (!input.report || input.report.status === "continue") return { action: "browse", task, text: "" }
  if (input.report.status === "done") return { action: "speak", text: input.report.message, finish: true }
  return { action: "speak", text: input.report.message, finish: false }
}

export async function liveChat(
  input: ConsultInput,
  complete: (input: { model: string; messages: ChatMessage[]; tools: ToolSpec[] }) => Promise<ModelTurn> = ({ model, messages, tools }) =>
    completeWithTools({ model, messages, tools }),
): Promise<ChatDecision> {
  const messages = chatMessages(input)
  const turn = await complete({ model: OPERO_CHAT_MODEL, messages, tools: [BROWSE_TOOL, FINISH_TOOL] })
  return decisionFrom(turn)
}

export function chatMessages(input: ConsultInput): ChatMessage[] {
  const messages: ChatMessage[] = [
    { role: "system", content: CHAT_PROMPT },
    ...input.thread.slice(-THREAD_RECENT).map((line) => ({
      role: line.role === "agent" ? "assistant" as const : "user" as const,
      content: line.text,
    })),
  ]
  if (input.notice) messages.push({ role: "user", content: input.notice })
  if (input.report) {
    const lines = ["Browser report", `status: ${input.report.status}`]
    if (input.report.blocker) lines.push(`blocker: ${input.report.blocker}`)
    if (input.report.ended) lines.push(`ended: ${input.report.ended}`)
    lines.push(`message: ${input.report.message}`)
    messages.push({ role: "user", content: lines.join("\n") })
  }
  return messages
}

export function decisionFrom(turn: ModelTurn): ChatDecision {
  const browse = turn.toolCalls.find((call) => call.name === "browse")
  if (browse) {
    const country = countryOf(browse.arguments)
    return { action: "browse", task: taskOf(browse.arguments), text: turn.content, ...(country ? { country } : {}) }
  }
  const finish = turn.toolCalls.some((call) => call.name === "finish")
  return { action: "speak", text: turn.content, finish }
}

function taskOf(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { task?: unknown }
    return typeof parsed.task === "string" ? parsed.task : ""
  } catch {
    return ""
  }
}

function countryOf(raw: string): string | undefined {
  try {
    const parsed = JSON.parse(raw) as { country?: unknown }
    if (typeof parsed.country !== "string") return undefined
    const code = parsed.country.trim().toUpperCase()
    return /^[A-Z]{2}$/.test(code) ? code : undefined
  } catch {
    return undefined
  }
}
