export type OperoThreadLine = { role: "user" | "agent"; text: string }

type TextBlock = { type?: string; text?: string }
type HistoryMessage = { role?: string; content?: TextBlock[] | string }

function textFromContent(content: HistoryMessage["content"]): string {
  if (typeof content === "string") return content.trim()
  if (!Array.isArray(content)) return ""
  return content
    .filter((b) => b && (b.type === "text" || b.text))
    .map((b) => (b.text ?? "").trim())
    .filter(Boolean)
    .join("\n")
}

export function threadFromHistoryMessages(messages: HistoryMessage[]): OperoThreadLine[] {
  const out: OperoThreadLine[] = []
  for (const message of messages) {
    const text = textFromContent(message.content)
    if (!text) continue
    if (message.role === "user") out.push({ role: "user", text })
    else if (message.role === "assistant") out.push({ role: "agent", text })
  }
  return out
}

export function activityFromToolEvent(event: {
  name?: string
  phase?: string
  summary?: string
}): string {
  const name = (event.name ?? "tool").trim() || "tool"
  const summary = (event.summary ?? event.phase ?? "").trim()
  return summary ? `${name}: ${summary}` : name
}

export function pushActivity(prior: string[], crumb: string, max = 8): string[] {
  const line = crumb.trim()
  if (!line) return prior
  return [...prior, line].slice(-max)
}