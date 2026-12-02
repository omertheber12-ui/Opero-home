import type { RemoteInput } from "../vm/types.ts"

/** Outbound page→house payloads used by the React shell (contract type names only). */

export type PageToHouseMessage =
  | { type: "mission"; text: string }
  | { type: "driver"; text: "user" | "agent" }
  | { type: "click"; x: number; y: number }
  | { type: "scroll"; direction: "up" | "down" }
  | { type: "type"; text: string }
  | { type: "press"; key: string }
  | {
      type: "credential_save"
      requestId: string
      fields: unknown[]
    }
  | { type: "credential_skip"; requestId: string }
  | { type: "language"; language: "en" | "he" }
  | { type: "level"; level: 1 | 2 }
  | { type: "vault_list" }
  | {
      type: "vault_upsert"
      id?: string
      name: string
      website: string
      fields: unknown[]
    }
  | { type: "vault_delete"; id: string }
  | { type: "vault_reveal"; id: string; fieldId: string }

/** Representative outbound messages for contract name checks in tests. */
export const outboundContractSamples: PageToHouseMessage[] = [
  { type: "mission", text: "Compare car insurance" },
  { type: "driver", text: "user" },
  { type: "driver", text: "agent" },
  { type: "click", x: 10, y: 20 },
  { type: "scroll", direction: "down" },
  { type: "type", text: "a" },
  { type: "press", key: "Enter" },
  { type: "credential_save", requestId: "c1", fields: [] },
  { type: "credential_skip", requestId: "c1" },
  { type: "language", language: "en" },
  { type: "level", level: 2 },
  { type: "vault_list" },
  {
    type: "vault_upsert",
    name: "Bank",
    website: "https://example.com",
    fields: [],
  },
  { type: "vault_delete", id: "v1" },
  { type: "vault_reveal", id: "v1", fieldId: "f1" },
]

export function remoteInputToHouseMessage(
  input: RemoteInput,
): PageToHouseMessage | null {
  switch (input.kind) {
    case "click":
      return { type: "click", x: input.x, y: input.y }
    case "scroll": {
      const direction = input.dy > 0 ? "down" : "up"
      return { type: "scroll", direction }
    }
    case "type":
      return { type: "type", text: input.text }
    case "press":
      return { type: "press", key: input.key }
    default: {
      const _exhaustive: never = input
      return _exhaustive
    }
  }
}