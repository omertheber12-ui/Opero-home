import { randomBytes } from "node:crypto"

export type CredentialField = { label: string; secret: boolean }
export type CredentialDraft = { site: string; domain: string; portal: string; purpose: string; fields: CredentialField[] }
export type CredentialRequest = CredentialDraft & { id: string }

const MAX_FIELDS = 8
const SECRET_WORDS = /password|pass|pin|code|סיסמה|קוד/i
const DEFAULT_FIELDS: CredentialField[] = [
  { label: "Username", secret: false },
  { label: "Password", secret: true },
]

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

export function parseCredentialDraft(record: Record<string, unknown>): CredentialDraft | null {
  const purpose = text(record.purpose)
  const domain = text(record.domain).replace(/^https?:\/\//, "").split("/")[0] ?? ""
  if (!purpose || !domain) return null
  const fields = Array.isArray(record.fields)
    ? record.fields
        .map((field) => (field && typeof field === "object" ? (field as Record<string, unknown>) : {}))
        .map((field) => ({ label: text(field.label), secret: field.secret === true }))
        .filter((field) => field.label)
        .slice(0, MAX_FIELDS)
    : []
  return {
    site: text(record.site) || domain,
    domain,
    portal: text(record.portal),
    purpose,
    fields: fields.length > 0 ? fields : DEFAULT_FIELDS,
  }
}

export function withRequestId(draft: CredentialDraft): CredentialRequest {
  return { ...draft, id: `cr-${randomBytes(4).toString("hex")}` }
}

export function credentialForMissing(description: string, url: string, purpose: string): CredentialRequest {
  let domain = ""
  try {
    domain = new URL(url).hostname
  } catch {
    domain = ""
  }
  return withRequestId({
    site: domain || description,
    domain,
    portal: "",
    purpose: purpose.trim() || description,
    fields: [{ label: description.trim(), secret: SECRET_WORDS.test(description) }],
  })
}