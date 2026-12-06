import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

type Cipher = { valueCipher: string; iv: string; tag: string }
type StoredField = Cipher & { id: string; label: string; secret: boolean }
type StoredEntry = {
  id: string
  name: string
  website: string
  purpose: string
  usedBy: string
  lastUsedAt: number | null
  fields: StoredField[]
}
type FlatEntry = Cipher & { description: string }

export type VaultFieldInput = { id?: string; label: string; secret: boolean; value?: string }
export type VaultEntryInput = {
  id?: string
  name: string
  website: string
  purpose?: string
  usedBy?: string
  fields: VaultFieldInput[]
}
export type VaultFieldView = { id: string; label: string; secret: boolean; value?: string }
export type VaultEntryView = {
  id: string
  name: string
  website: string
  purpose: string
  usedBy: string
  lastUsedAt: number | null
  fields: VaultFieldView[]
}

export function loadKey(raw: string): Buffer {
  const key = Buffer.from(raw, "base64")
  if (key.length !== 32) throw new Error("OPERO_VAULT_KEY must be 32 bytes base64")
  return key
}

export function transcript(parts: string[], secrets: string[]): string {
  return parts
    .map((part) => secrets.reduce((text, secret) => (secret ? text.split(secret).join("[secret]") : text), part))
    .join("\n")
}

function fits(field: string, saved: string): boolean {
  const left = field.trim().toLowerCase()
  const right = saved.trim().toLowerCase()
  if (!left || !right) return false
  return left.includes(right) || right.includes(left)
}

/** A login with no website may be used anywhere; otherwise only on that host or its subdomains. */
export function siteMatches(website: string, url: string | undefined): boolean {
  const site = website.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0] ?? ""
  if (!site || !url) return true
  try {
    const host = new URL(url).hostname.toLowerCase()
    return host === site || host.endsWith(`.${site}`)
  } catch {
    return false
  }
}

function newId(): string {
  return randomBytes(6).toString("hex")
}

function detailName(entry: StoredEntry, field: StoredField): string {
  return entry.name === field.label ? field.label : `${entry.name} ${field.label}`.trim()
}

export class Vault {
  private entries: StoredEntry[] = []
  private persistChain: Promise<void> = Promise.resolve()

  constructor(
    private readonly filePath: string,
    private readonly key: Buffer,
  ) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.filePath, "utf8")) as unknown
      if (Array.isArray(raw)) {
        this.entries = (raw as FlatEntry[]).map((flat) => this.fromFlat(flat))
        this.entries.forEach((entry) => entry.fields.forEach((field) => this.decrypt(field)))
        await this.persist()
        return
      }
      this.entries = (raw as { entries: StoredEntry[] }).entries
      this.entries.forEach((entry) => entry.fields.forEach((field) => this.decrypt(field)))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        this.entries = []
        return
      }
      throw error
    }
  }

  whenIdle(): Promise<void> {
    return this.persistChain
  }

  list(): VaultEntryView[] {
    return [...this.entries].reverse().map((entry) => ({
      id: entry.id,
      name: entry.name,
      website: entry.website,
      purpose: entry.purpose,
      usedBy: entry.usedBy,
      lastUsedAt: entry.lastUsedAt,
      fields: entry.fields.map((field) =>
        field.secret
          ? { id: field.id, label: field.label, secret: true }
          : { id: field.id, label: field.label, secret: false, value: this.decrypt(field) },
      ),
    }))
  }

  async upsert(input: VaultEntryInput): Promise<string> {
    const existing = input.id ? this.entries.find((entry) => entry.id === input.id) : undefined
    if (input.id && !existing) throw new Error("Unknown login id.")
    const fields: StoredField[] = []
    for (const field of input.fields) {
      const label = field.label.trim()
      if (!label) continue
      const before = field.id ? existing?.fields.find((saved) => saved.id === field.id) : undefined
      if (typeof field.value === "string" && field.value !== "") {
        fields.push({ id: before?.id ?? newId(), label, secret: field.secret, ...this.encrypt(field.value) })
      } else if (before) {
        fields.push({ ...before, label })
      }
    }
    if (fields.length === 0) throw new Error("A login needs at least one field with a value.")
    const entry: StoredEntry = {
      id: existing?.id ?? newId(),
      name: input.name.trim() || fields[0]!.label,
      website: input.website.trim(),
      purpose: existing?.purpose || input.purpose?.trim() || "",
      usedBy: existing?.usedBy || input.usedBy?.trim() || "",
      lastUsedAt: existing?.lastUsedAt ?? null,
      fields,
    }
    this.entries = existing ? this.entries.map((saved) => (saved.id === entry.id ? entry : saved)) : [...this.entries, entry]
    await this.persist()
    return entry.id
  }

  async delete(id: string): Promise<boolean> {
    const before = this.entries.length
    this.entries = this.entries.filter((entry) => entry.id !== id)
    if (this.entries.length === before) return false
    await this.persist()
    return true
  }

  reveal(id: string, fieldId: string): string | null {
    const field = this.entries.find((entry) => entry.id === id)?.fields.find((saved) => saved.id === fieldId)
    return field ? this.decrypt(field) : null
  }

  async save(description: string, value: string): Promise<void> {
    await this.upsert({ name: description, website: "", fields: [{ label: description, secret: true, value }] })
  }

  async remove(description: string): Promise<boolean> {
    const match = this.entries.find((entry) => entry.name === description)
    return match ? this.delete(match.id) : false
  }

  descriptions(): string[] {
    return this.entries.flatMap((entry) => entry.fields.map((field) => detailName(entry, field)))
  }

  fillDetail(description: string, url?: string): { status: "filled" } | { status: "missing" } {
    return this.match(description, url) ? { status: "filled" } : { status: "missing" }
  }

  readValue(description: string, url?: string): string | null {
    const found = this.match(description, url)
    if (!found) return null
    found.entry.lastUsedAt = Date.now()
    void this.persist().catch(() => {})
    return this.decrypt(found.field)
  }

  values(): string[] {
    return this.entries.flatMap((entry) => entry.fields.map((field) => this.decrypt(field)))
  }

  private match(description: string, url?: string): { entry: StoredEntry; field: StoredField } | null {
    const matches = this.entries.flatMap((entry) =>
      siteMatches(entry.website, url)
        ? entry.fields.filter((field) => fits(description, detailName(entry, field))).map((field) => ({ entry, field }))
        : [],
    )
    return matches.length === 1 ? matches[0]! : null
  }

  private fromFlat(flat: FlatEntry): StoredEntry {
    return {
      id: newId(),
      name: flat.description,
      website: "",
      purpose: "",
      usedBy: "",
      lastUsedAt: null,
      fields: [{ id: newId(), label: flat.description, secret: true, valueCipher: flat.valueCipher, iv: flat.iv, tag: flat.tag }],
    }
  }

  private encrypt(value: string): Cipher {
    const iv = randomBytes(12)
    const cipher = createCipheriv("aes-256-gcm", this.key, iv)
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()])
    return { valueCipher: encrypted.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") }
  }

  private persist(): Promise<void> {
    const run = this.persistChain.then(async () => {
      const body = JSON.stringify({ version: 2, entries: this.entries }, null, 2)
      const dir = dirname(this.filePath)
      await mkdir(dir, { recursive: true })
      const tmp = join(dir, `.${basename(this.filePath)}.${randomBytes(6).toString("hex")}.tmp`)
      try {
        await writeFile(tmp, body)
        await rename(tmp, this.filePath)
      } catch (error) {
        await unlink(tmp).catch(() => {})
        throw error
      }
    })
    this.persistChain = run.catch(() => {})
    return run
  }

  private decrypt(field: Cipher): string {
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(field.iv, "base64"))
    decipher.setAuthTag(Buffer.from(field.tag, "base64"))
    return Buffer.concat([decipher.update(Buffer.from(field.valueCipher, "base64")), decipher.final()]).toString("utf8")
  }
}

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
