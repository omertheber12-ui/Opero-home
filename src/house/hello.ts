import type { Language, Level, Mission } from "../mission-rules.js"
import type { CredentialRequest } from "../vault/credential-request.js"
import type { VaultEntryView } from "../vault/vault.js"

export type HelloInput = {
  level: Level
  language: Language
  workStatusPollMs: number
  ready: boolean
  mode: string
  vaultItems: VaultEntryView[]
  messages: Array<{ role: "user" | "agent"; text: string }>
  /** The loop's live mission, if any. */
  mission: Mission | null
  /** The last mission in the conversation, sent when there is no live one. */
  lastMission: Mission | null
  pendingCredential: CredentialRequest | null
}

export type HelloEvent =
  | { type: "settings"; level: Level; language: Language; workStatusPollMs: number }
  | { type: "ready"; ready: boolean; mode: string }
  | { type: "vault"; items: VaultEntryView[] }
  | { type: "thread"; messages: Array<{ role: "user" | "agent"; text: string }> }
  | { type: "plan"; mission: Mission }
  | { type: "credential_request"; request: CredentialRequest }

/** The events a page gets when it connects, in the order the socket sends them. */
export function helloEvents(input: HelloInput): HelloEvent[] {
  const events: HelloEvent[] = [
    { type: "settings", level: input.level, language: input.language, workStatusPollMs: input.workStatusPollMs },
    { type: "ready", ready: input.ready, mode: input.mode },
    { type: "vault", items: input.vaultItems },
    {
      type: "thread",
      messages: input.messages.map((message) => ({ role: message.role, text: message.text })),
    },
  ]
  if (input.mission) events.push({ type: "plan", mission: input.mission })
  else if (input.lastMission) events.push({ type: "plan", mission: input.lastMission })
  if (input.pendingCredential) events.push({ type: "credential_request", request: input.pendingCredential })
  return events
}
