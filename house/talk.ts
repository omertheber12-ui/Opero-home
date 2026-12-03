import { ON_IT_FALLBACK } from "./config.js"

export function replyText(value: unknown): string {
  if (value && typeof value === "object" && typeof (value as { text?: unknown }).text === "string") {
    const text = (value as { text: string }).text.trim()
    if (text) return text
  }
  return ON_IT_FALLBACK
}

export function talkPrompt(text: string, log: unknown[]): string {
  return `${text}\n${JSON.stringify(log)}`
}
