# Vault Sign-in Card and Vault Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When the agent needs a login, it says why in chat and opens a small sign-in card right in the chat. The person adds or removes rows, sees that everything is saved encrypted, and saves to the Vault. The Vault becomes its own screen where saved logins can be viewed, revealed, edited and deleted.

**Architecture:** Three pull requests — contract first (the shared certificate), then house and page in parallel. The Vault becomes named logins with per-field encryption. The planner returns `credentials`; the loop waits; the page answers with `credential_save` / `credential_skip`. Values never enter the thread, the trace, or chat. Old `vault_save` / `vault_remove` stay live until the page ships. Design REST endpoints map onto socket messages only.

**Tech Stack:** TypeScript (tsx, vitest) for the house; plain HTML, CSS and JS for the page (`frontend/index.html`, `frontend/labels.js`); `frontend/socket-contract.json` for the contract (regenerate with `node scripts/generate-contract-tables.mjs`).

**Source of truth for the design:** the "Sign-in request in chat" and "Vault screen" sections of the Opero UI Handoff Spec (screens 70–78 and 80–88 in `opero-ui-screens.zip`).

```mermaid
flowchart LR
  person[You] -->|mission| page[Page]
  page -->|credential_save / vault_*| house[House]
  house -->|credential_request / vault| page
  contract[Socket contract] -->|locks shapes| house
  contract -->|locks shapes| page
  house -->|status| cert[Lane certificate]
  page -->|status| cert
```

---

## DevOps certificate (existing mechanism)

**Authority:** `frontend/socket-contract.json` + generated tables in `frontend/CONTRACT.md`. `npm run lanes` fails mixed zones. That is the certificate — do not invent a second service.

**Handoff file:** create `docs/superpowers/plans/vault-logins-certificate.md` in Task A1. Both feature agents update their row when they open a PR. It is status only; shapes live in the JSON.

**Prerequisites (do not rebuild):** `contract/verify-pause-names` → `feat/opero-ui-handoff` → `feat/insurance-agent` (page). `fix/chat-offers-vault` (house `vaultRule`). Base house on `fix/chat-offers-vault`; base page on `feat/insurance-agent`. Both rebase onto `contract/vault-logins` after Phase A merges.

---

## Manager brief (orchestrating session)

You do **not** implement Phases B and C yourself. After Phase A merges:

1. Refresh the certificate with the contract PR number.
2. Dispatch **House** (Phase B) and **Page** (Phase C) **in the same turn**, each with the hard ban list below.
3. Challenge their PRs (wrong lane? secret in a message? `vault_save` removed too early? card without purpose?). Send them back if needed.
4. Stop when both PRs are open. Do not review-pass or merge your own work.

**Hard ban list (both agents):** no other lane’s files; no contract edits in a feature PR; no secrets in `message` / `thread` / `trace` / logs; no invented socket types; zone tests + `npm run lanes` before opening a PR.

**House agent skills:** `executing-plans` (or subagent-driven-development). Think WebSocket in `src/chat/server.ts`, not REST (`create-a-backend` for shape only).

**Page agent skills:** `frontend-design` (match Opero navy/teal handoff; no new brand kit), `executing-plans`.

**House challenge questions:** Can a secret appear in any emitted event JSON? Does fill on the wrong host refuse and open a card? Does a save for the wrong `requestId` no-op?

**Page challenge questions:** Are every new `send({ type: "…" })` literals present? Does Show call `vault_reveal`? Did you remove the overlay without breaking the header Vault control?

---

## Pull requests and order

The lanes check (`npm run lanes`) does not allow mixing lanes, so this ships as three pull requests:

1. **Contract:** `contract/vault-logins`. Adds the new message types. Class `contract`. **Must merge first.**
2. **House:** `feat/vault-logins-house`, based on `fix/chat-offers-vault` + contract. Class `behavior`.
3. **Page:** `feat/vault-logins-page`, based on `feat/insurance-agent` + contract. Class `behavior`.

After the contract merges, house and page run **in parallel**. The house keeps answering the old `vault_save` and `vault_remove` messages until the page pull request lands.

## Socket messages (design endpoint → socket message)

| Design endpoint | Page → house | House → page |
|---|---|---|
| `GET /vault` | `vault_list` (exists) | `vault` with `items: VaultEntryView[]` (shape stays `array`) |
| `POST /vault/:id/reveal/:fieldId` | `vault_reveal { id, fieldId }` | `vault_reveal { id, fieldId, value }` |
| `POST /vault`, `PATCH /vault/:id` | `vault_upsert { id?, name, website, fields }` | `vault_result` (exists), then `vault` |
| `DELETE /vault/:id` | `vault_delete { id }` | `vault_result`, then `vault` |
| `POST /agents/:id/credential-requests/:requestId` | `credential_save { requestId, fields }` / `credential_skip { requestId }` | `credential_request { request: null }`, then the agent's chat message |
| (agent asks) | — | `credential_request { request }` |

`VaultEntryView` = `{ id, name, website, purpose, usedBy, lastUsedAt, fields: [{ id, label, secret, value? }] }`. `value` is present only for fields that are not secret. Secret values leave the house only through `vault_reveal`.

## File map

House:
- Modify `src/vault/vault.ts`: logins with fields, migration from the flat file, per-site use, reveal.
- Create `src/vault/credential-request.ts`: the request type, its parser and a fallback request for a missing detail.
- Modify `src/agent/planner.ts`: the `credentials` reply in plan and converse, and the prompt rule.
- Modify `src/agent/loop.ts`: pending request, save, skip, and the `credential_request` event.
- Modify `src/chat/server.ts`: the new socket messages, and resending the pending request on connect.
- Modify `src/config.ts`: the new chat lines.
- Tests: `test/vault.test.ts`, `test/credential-request.test.ts` (new), `test/steer.test.ts`, `test/loop.test.ts`.

Contract:
- Modify `frontend/socket-contract.json` and `frontend/CONTRACT.md`.

Page:
- Modify `frontend/index.html`: the sign-in card in chat, the `#vault` screen, and the header Vault pill linking to `#vault`. The old vault overlay is removed.
- Modify `frontend/labels.js`: new English and Hebrew keys.
- Modify `frontend/test/page.test.ts`: the card and the screen exist, and every new `send` type is in the contract.

---

## Phase A: Contract pull request

### Task A1: Add the vault login and credential messages

**Files:**
- Create: `docs/superpowers/plans/vault-logins-certificate.md`
- Modify: `frontend/socket-contract.json`
- Modify: `frontend/CONTRACT.md` (the generated type section)
- Test: `test/socket-contract.test.ts` (existing test "keeps the generated type tables equal to the JSON")

- [ ] **Step 0: Create the lane certificate**

Write `docs/superpowers/plans/vault-logins-certificate.md`:

```markdown
# Vault logins — lane certificate

**Contract branch:** `contract/vault-logins`
**Contract SHA / PR:** _(fill after open)_

## Locked shapes
See the socket message table in `docs/superpowers/plans/2026-11-30-vault-sign-in-card.md`. Do not diverge.

## Status
| Lane | Status | PR | Notes for the other lane |
| --- | --- | --- | --- |
| Contract | in progress | | |
| House | not started | | Keep `vault_save` / `vault_remove` |
| Page | not started | | Ignore unknown types until house ships |

## Compatibility
- House accepts old vault messages until the page PR merges.
- Secret values leave the house only on `vault_reveal` (and arrive only on save/upsert). Never listed on `vault`.
```

- [ ] **Step 1: Add the page → house types** to `pageToHouse`, after `vault_remove`:

```json
{
  "type": "vault_upsert",
  "fields": [
    { "name": "id", "shape": "string", "required": false },
    { "name": "name", "shape": "string", "required": true },
    { "name": "website", "shape": "string", "required": true },
    { "name": "fields", "shape": "array", "required": true }
  ]
},
{ "type": "vault_delete", "fields": [{ "name": "id", "shape": "string", "required": true }] },
{
  "type": "vault_reveal",
  "fields": [
    { "name": "id", "shape": "string", "required": true },
    { "name": "fieldId", "shape": "string", "required": true }
  ]
},
{
  "type": "credential_save",
  "fields": [
    { "name": "requestId", "shape": "string", "required": true },
    { "name": "fields", "shape": "array", "required": true }
  ]
},
{ "type": "credential_skip", "fields": [{ "name": "requestId", "shape": "string", "required": true }] }
```

- [ ] **Step 2: Add the house → page types** to `houseToPage`, after `vault_result`:

```json
{
  "type": "vault_reveal",
  "fields": [
    { "name": "id", "shape": "string", "required": true },
    { "name": "fieldId", "shape": "string", "required": true },
    { "name": "value", "shape": "string", "required": true }
  ]
},
{ "type": "credential_request", "fields": [{ "name": "request", "shape": "object | null", "required": true }] }
```

- [ ] **Step 3: Regenerate the type section of `frontend/CONTRACT.md`.**

```bash
node scripts/generate-contract-tables.mjs
```

Under the tables (outside the generated markers if needed, or in the prose section of CONTRACT.md after the tables), add one paragraph: "`vault.items` is a list of logins `{ id, name, website, purpose, usedBy, lastUsedAt, fields: [{ id, label, secret, value? }] }`. A secret field never carries `value`; the page asks for it with `vault_reveal`. `credential_save.fields` is `[{ label, secret, value }]`. `credential_request.request` is `{ id, site, domain, portal, purpose, fields: [{ label, secret }] }`, or null when no sign-in is pending."

- [ ] **Step 4: Run the checks**

Run: `npx vitest run test/socket-contract.test.ts && npm test --prefix frontend && npm run lanes`
Expected: all pass, and lanes reports a contract-only diff.

- [ ] **Step 5: Commit and open the contract PR**

```bash
git add frontend/socket-contract.json frontend/CONTRACT.md docs/superpowers/plans/vault-logins-certificate.md
git commit -m "Add vault login and sign-in card messages to the socket contract."
```

Update the certificate with the PR number. Class `contract`. Then the manager may dispatch Phase B and Phase C in parallel.

---

## Phase B: House pull request

### Task B1: Vault logins with fields

**Files:**
- Modify: `src/vault/vault.ts`
- Test: `test/vault.test.ts`

- [ ] **Step 1: Write the failing tests.** Append to `test/vault.test.ts`:

```ts
async function freshVault() {
  const dir = await mkdtemp(join(tmpdir(), "opero-vault-"))
  dirs.push(dir)
  const file = join(dir, "vault.json")
  const key = loadKey(randomBytes(32).toString("base64"))
  return { file, key, vault: new Vault(file, key) }
}

describe("vault logins", () => {
  it("saves a login with fields and lists it without secret values", async () => {
    const { vault } = await freshVault()
    const id = await vault.upsert({
      name: "Har HaBituach",
      website: "harb.cma.gov.il",
      purpose: "Read your policies on Har HaBituach",
      usedBy: "Insurance agent",
      fields: [
        { label: "ID number", secret: false, value: "123456789" },
        { label: "Password", secret: true, value: "pa55" },
      ],
    })
    const [entry] = vault.list()
    expect(entry?.id).toBe(id)
    expect(entry?.fields.map((field) => field.label)).toEqual(["ID number", "Password"])
    expect(entry?.fields[0]?.value).toBe("123456789")
    expect(entry?.fields[1]?.value).toBeUndefined()
    expect(JSON.stringify(vault.list())).not.toContain("pa55")
  })

  it("reveals one secret field by id", async () => {
    const { vault } = await freshVault()
    const id = await vault.upsert({ name: "Bank", website: "bank.co.il", fields: [{ label: "Password", secret: true, value: "pa55" }] })
    const fieldId = vault.list()[0]!.fields[0]!.id
    expect(vault.reveal(id, fieldId)).toBe("pa55")
    expect(vault.reveal(id, "nope")).toBeNull()
  })

  it("keeps a stored value when an edit leaves the value out, and drops removed rows", async () => {
    const { vault } = await freshVault()
    const id = await vault.upsert({
      name: "Bank",
      website: "bank.co.il",
      fields: [
        { label: "Username", secret: false, value: "omer" },
        { label: "Password", secret: true, value: "pa55" },
      ],
    })
    const [user, pass] = vault.list()[0]!.fields
    await vault.upsert({ id, name: "My bank", website: "bank.co.il", fields: [{ id: pass!.id, label: "Password", secret: true }] })
    const entry = vault.list()[0]!
    expect(entry.name).toBe("My bank")
    expect(entry.fields).toHaveLength(1)
    expect(vault.reveal(id, pass!.id)).toBe("pa55")
    expect(entry.fields.some((field) => field.id === user!.id)).toBe(false)
  })

  it("fills a detail only on the login's own site and records the use", async () => {
    const { vault } = await freshVault()
    await vault.upsert({ name: "Har HaBituach", website: "harb.cma.gov.il", fields: [{ label: "Password", secret: true, value: "pa55" }] })
    expect(vault.readValue("Har HaBituach password", "https://harb.cma.gov.il/login")).toBe("pa55")
    expect(vault.readValue("Har HaBituach password", "https://evil.example/login")).toBeNull()
    expect(vault.fillDetail("Har HaBituach password", "https://evil.example/login")).toEqual({ status: "missing" })
    expect(vault.list()[0]!.lastUsedAt).toBeTypeOf("number")
  })

  it("deletes a login by id", async () => {
    const { vault } = await freshVault()
    const id = await vault.upsert({ name: "Bank", website: "", fields: [{ label: "PIN", secret: true, value: "1" }] })
    expect(await vault.delete(id)).toBe(true)
    expect(vault.list()).toEqual([])
  })

  it("reads an old flat vault file as one-field logins", async () => {
    const { file, key } = await freshVault()
    const old = new Vault(file, key)
    await old.save("CNBC password", "secret-value")
    const { writeFile, readFile } = await import("node:fs/promises")
    const flat = (JSON.parse(await readFile(file, "utf8")) as { entries: Array<{ fields: Array<Record<string, string>> }> }).entries.map((entry) => ({
      description: "CNBC password",
      valueCipher: entry.fields[0]!.valueCipher,
      iv: entry.fields[0]!.iv,
      tag: entry.fields[0]!.tag,
    }))
    await writeFile(file, JSON.stringify(flat))
    const reopened = new Vault(file, key)
    await reopened.load()
    expect(reopened.descriptions()).toEqual(["CNBC password"])
    expect(reopened.readValue("CNBC password")).toBe("secret-value")
  })
})
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `npx vitest run test/vault.test.ts`
Expected: FAIL with `vault.upsert is not a function`.

- [ ] **Step 3: Replace the body of `src/vault/vault.ts`.** Keep `loadKey` and `transcript` as they are. Replace `Entry`, `fits` and `class Vault` with:

```ts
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

  constructor(
    private readonly filePath: string,
    private readonly key: Buffer,
  ) {}

  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await readFile(this.filePath, "utf8")) as unknown
      this.entries = Array.isArray(raw) ? (raw as FlatEntry[]).map((flat) => this.fromFlat(flat)) : (raw as { entries: StoredEntry[] }).entries
      this.entries.forEach((entry) => entry.fields.forEach((field) => this.decrypt(field)))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        this.entries = []
        return
      }
      throw error
    }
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

  /** Creates a login, or updates one by id. A field without a value keeps its stored value. Rows left out are removed. */
  async upsert(input: VaultEntryInput): Promise<string> {
    const existing = input.id ? this.entries.find((entry) => entry.id === input.id) : undefined
    const fields: StoredField[] = []
    for (const field of input.fields) {
      const label = field.label.trim()
      if (!label) continue
      const before = field.id ? existing?.fields.find((saved) => saved.id === field.id) : undefined
      if (typeof field.value === "string" && field.value !== "") {
        fields.push({ id: before?.id ?? newId(), label, secret: field.secret, ...this.encrypt(field.value) })
      } else if (before) {
        fields.push({ ...before, label, secret: field.secret })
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

  /** Kept for the old page: one login with one secret field. */
  async save(description: string, value: string): Promise<void> {
    await this.upsert({ name: description, website: "", fields: [{ label: description, secret: true, value }] })
  }

  /** Kept for the old page: removes logins with this name. */
  async remove(description: string): Promise<boolean> {
    const match = this.entries.find((entry) => entry.name === description)
    return match ? this.delete(match.id) : false
  }

  /** Names the agents can ask for, one per field. Never values. */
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
    void this.persist()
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

  private async persist(): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true })
    await writeFile(this.filePath, JSON.stringify({ version: 2, entries: this.entries }, null, 2))
  }

  private decrypt(field: Cipher): string {
    const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(field.iv, "base64"))
    decipher.setAuthTag(Buffer.from(field.tag, "base64"))
    return Buffer.concat([decipher.update(Buffer.from(field.valueCipher, "base64")), decipher.final()]).toString("utf8")
  }
}
```

Note that `fits("Har HaBituach password", "Har HaBituach Password")` matches because both sides are lowercased.

- [ ] **Step 4: Run the vault tests and the whole suite**

Run: `npx vitest run test/vault.test.ts && npx vitest run && npx tsc --noEmit -p .`
Expected: PASS. The four old vault tests still pass through `save`, `remove`, `descriptions` and `fillDetail`.

- [ ] **Step 5: Commit**

```bash
git add src/vault/vault.ts test/vault.test.ts
git commit -m "Store vault logins with named fields, per-site use and reveal."
```

### Task B2: Pass the page URL when filling a detail

**Files:**
- Modify: `src/agent/loop.ts` (the `fill_detail` branch near line 1151)
- Test: `test/loop.test.ts`

- [ ] **Step 1: Write the failing test.** In `test/loop.test.ts`, use the existing fake-vault helper if there is one. If not, give the loop a real `Vault` in a temp dir. Save `{ name: "Site", website: "other.example", fields: [{ label: "Password", secret: true, value: "pa55" }] }`. Script the action agent to return `{ "type": "fill_detail", "description": "Site Password" }` while the fake computer reports `https://example.com/login`. Assert that the loop emits a `credential_request` event (added in B4), and that the fake computer's typed text never contains `pa55`.

```ts
it("does not fill a saved login on a different site", async () => {
  const { loop, events, typed } = await loopWithVaultLogin({
    login: { name: "Site", website: "other.example", fields: [{ label: "Password", secret: true, value: "pa55" }] },
    pageUrl: "https://example.com/login",
    actions: [{ type: "fill_detail", description: "Site Password" }],
  })
  await loop.acceptMission("Sign in to example.com")
  expect(typed.join("")).not.toContain("pa55")
  expect(events.some((event) => event.type === "credential_request" && event.request !== null)).toBe(true)
})
```

Build `loopWithVaultLogin` next to the file's existing loop factory. Reuse that factory and pass `vault`, a computer whose `snapshot()` returns `pageUrl`, a `type` spy that pushes into `typed`, and a scripted model that returns `actions` in order and then `{ "type": "done", "evidence": "" }`.

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run test/loop.test.ts -t "different site"`
Expected: FAIL. No `credential_request` event yet.

- [ ] **Step 3: Pass the URL.** In the `fill_detail` branch, the loop already has the current page URL as `url` in that scope; it is passed to `decidePolicy` a few lines above. Change:

```ts
const status = this.deps.vault.fillDetail(action.description)
...
const value = this.deps.vault.readValue(action.description)
```

to:

```ts
const status = this.deps.vault.fillDetail(action.description, url)
...
const value = this.deps.vault.readValue(action.description, url)
```

If `url` is not in scope in that function, read it the same way `decidePolicy` gets it (`const url = this.previousUrl`), and add that line at the top of the branch.

The test passes only after B4. Leave it failing, move on, and re-run it at the end of B4.

- [ ] **Step 4: Commit**

```bash
git add src/agent/loop.ts test/loop.test.ts
git commit -m "Fill a vault detail only on the login's own site."
```

### Task B3: Credential request type

**Files:**
- Create: `src/vault/credential-request.ts`
- Test: `test/credential-request.test.ts`

- [ ] **Step 1: Write the failing test** in `test/credential-request.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { credentialForMissing, parseCredentialDraft } from "../src/vault/credential-request.js"

describe("credential request", () => {
  it("reads the planner's draft and defaults to username and password", () => {
    expect(
      parseCredentialDraft({ site: "Har HaBituach", domain: "harb.cma.gov.il", purpose: "Read your policies", portal: "Personal area" }),
    ).toEqual({
      site: "Har HaBituach",
      domain: "harb.cma.gov.il",
      portal: "Personal area",
      purpose: "Read your policies",
      fields: [
        { label: "Username", secret: false },
        { label: "Password", secret: true },
      ],
    })
  })

  it("refuses a draft without a purpose", () => {
    expect(parseCredentialDraft({ site: "X", domain: "x.com", purpose: " " })).toBeNull()
  })

  it("keeps the planner's fields, up to eight", () => {
    const draft = parseCredentialDraft({
      site: "Har HaBituach",
      domain: "harb.cma.gov.il",
      purpose: "Read your policies",
      fields: [{ label: "ID number", secret: false }, { label: "Date issued", secret: false }, { label: "", secret: true }],
    })
    expect(draft?.fields).toEqual([
      { label: "ID number", secret: false },
      { label: "Date issued", secret: false },
    ])
  })

  it("builds a one-field request when the vault lacks a detail", () => {
    const request = credentialForMissing("Password", "https://portal.example.com/login", "Check my insurance")
    expect(request.domain).toBe("portal.example.com")
    expect(request.purpose).toBe("Check my insurance")
    expect(request.fields).toEqual([{ label: "Password", secret: true }])
    expect(request.id).toMatch(/^cr-/)
  })
})
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx vitest run test/credential-request.test.ts`
Expected: FAIL. The module does not exist.

- [ ] **Step 3: Create `src/vault/credential-request.ts`:**

```ts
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

/** Reads the planner's `credentials` reply. The purpose is required: the card never shows without it. */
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

/** The action agent hit a field the vault cannot fill: ask for just that field on this site. */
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
```

- [ ] **Step 4: Run it and confirm it passes**

Run: `npx vitest run test/credential-request.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/vault/credential-request.ts test/credential-request.test.ts
git commit -m "Add the credential request the sign-in card is built from."
```

### Task B4: The planner can ask for sign-in details

**Files:**
- Modify: `src/agent/planner.ts`
- Test: `test/steer.test.ts`

- [ ] **Step 1: Write the failing tests.** Append to `test/steer.test.ts`:

```ts
describe("credentials reply", () => {
  const record = {
    type: "credentials",
    text: "To read your policies I need to sign in to Har HaBituach. I won't change anything.",
    site: "Har HaBituach",
    domain: "harb.cma.gov.il",
    purpose: "Read your policies on Har HaBituach",
    fields: [{ label: "ID number", secret: false }, { label: "Password", secret: true }],
  }

  it("is read by parsePlan", () => {
    const result = parsePlan(record)
    expect(result.type).toBe("credentials")
    if (result.type === "credentials") {
      expect(result.text).toContain("Har HaBituach")
      expect(result.draft.fields).toHaveLength(2)
    }
  })

  it("is read by parseSteer", () => {
    expect(parseSteer(record).type).toBe("credentials")
  })

  it("falls back to a reply when the purpose is missing", () => {
    expect(parseSteer({ ...record, purpose: "" })).toEqual({ type: "reply", text: record.text })
  })

  it("tells the planner to return credentials instead of asking in chat", () => {
    const system = String(buildPlanMessages({ request: "Check my insurance", language: "he", vaultItems: [] })[0]?.content)
    expect(system).toContain('"type":"credentials"')
  })
})
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `npx vitest run test/steer.test.ts -t "credentials reply"`
Expected: FAIL.

- [ ] **Step 3: Extend the types.** In `src/agent/planner.ts`, import the parser and extend both unions:

```ts
import { parseCredentialDraft, type CredentialDraft } from "../vault/credential-request.js"

export type PlanResult =
  | { type: "plan"; end: string; steps: Step[]; outcome: Outcome }
  | { type: "ask"; question: string }
  | { type: "credentials"; text: string; draft: CredentialDraft }

export type Steer =
  | { type: "reply"; text: string }
  | { type: "guide"; text: string; note: string }
  | { type: "replan"; text: string; steps: Step[] }
  | { type: "resume"; text: string }
  | { type: "stop"; question: string }
  | { type: "start" }
  | { type: "credentials"; text: string; draft: CredentialDraft }
```

- [ ] **Step 4: Parse it.** Add this helper below `steerText`:

```ts
function credentialsFrom(record: Record<string, unknown>): { type: "credentials"; text: string; draft: CredentialDraft } | null {
  if (record.type !== "credentials") return null
  const draft = parseCredentialDraft(record)
  return draft ? { type: "credentials", text: steerText(record), draft } : null
}
```

In `parsePlan`, make this the first line after `const record = asRecord(value)`:

```ts
const credentials = credentialsFrom(record)
if (credentials) return credentials
if (record.type === "credentials") return { type: "ask", question: steerText(record) || DEFAULT_ASK_QUESTION }
```

In `parseSteer`, add the same two lines after `const record = asRecord(value)`, with the fallback returning `{ type: "reply", text: steerText(record) || UNREAD_PLAN }`.

- [ ] **Step 5: Replace `vaultRule` with the sign-in rule:**

```ts
export function vaultRule(items: string[] = []): string {
  const saved = items.length > 0 ? items.map((item) => JSON.stringify(item)).join(", ") : "none yet"
  return `The person has a Vault in Opero for sign-in details. Saved vault details (names only): ${saved}.
Never ask the person to type a password, ID number, card number or code value into this chat, and never repeat one.
When the mission needs a login that is not saved, or the person asks how to give you one safely, reply {"type":"credentials","text":"...","site":"...","domain":"...","portal":"...","purpose":"...","fields":[{"label":"...","secret":false}]}.
text: one plain message saying why you need to sign in there, and promising you will not pay, sign or change anything without their OK.
purpose: one line saying what the details are used for, shown on the card under USED FOR. Always send it.
fields: the fields that site's sign-in form asks for, in its order (usually Username and Password). secret is true for passwords, PINs and codes.
The page shows a small sign-in card in the chat; the values go straight to the Vault, never to the chat. Do not return credentials when the needed details are already saved.
A one-time SMS code is not stored in the Vault: the person sends it when the agent asks for it.`
}
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run test/steer.test.ts && npx tsc --noEmit -p .`
Expected: steer tests pass. `tsc` fails in `loop.ts` on the exhaustive `switch (steer.type)` and on `planned.type`; Task B5 fixes that.

- [ ] **Step 7: Commit after B5** (the tree must compile before committing).

### Task B5: The loop waits for the card, saves, skips and continues

**Files:**
- Modify: `src/agent/loop.ts`
- Modify: `src/config.ts`
- Test: `test/loop.test.ts`

- [ ] **Step 1: Add the chat lines** to `src/config.ts`, next to `NEED_VAULT_DETAIL`:

```ts
export const SIGN_IN_SAVED = (site: string) => `Thanks. Signing in to ${site} now — you can watch it on my computer.`
export const SIGN_IN_SAVED_ROW = (site: string, count: number) => `Saved to your Vault · ${site} · ${count} ${count === 1 ? "field" : "fields"}`
export const SIGN_IN_SKIPPED = "Sign-in skipped. I'll continue with what I can see without signing in."
export const SIGN_IN_WAITING = "Waiting for your sign-in details"
```

- [ ] **Step 2: Write the failing loop tests.** Append to `test/loop.test.ts`, using the file's existing loop factory with a scripted planner:

```ts
describe("sign-in card", () => {
  const draft = {
    site: "Har HaBituach",
    domain: "harb.cma.gov.il",
    portal: "",
    purpose: "Read your policies",
    fields: [{ label: "ID number", secret: false }, { label: "Password", secret: true }],
  }

  it("emits a credential request and waits", async () => {
    const { loop, events } = await loopWithPlanner([{ type: "credentials", text: "I need to sign in.", draft }])
    await loop.acceptMission("Check my insurance")
    const request = events.find((event) => event.type === "credential_request")
    expect(request && request.type === "credential_request" ? request.request?.purpose : null).toBe("Read your policies")
    expect(loop.mission?.status).toBe("waiting_on_user")
    expect(loop.pendingCredential?.fields).toHaveLength(2)
  })

  it("saves to the vault without the values reaching the chat, then plans again", async () => {
    const { loop, events, vault } = await loopWithPlanner([
      { type: "credentials", text: "I need to sign in.", draft },
      { type: "plan", end: "policies listed", outcome: "read", steps: [{ id: "s1", text: "Sign in", site: "harb.cma.gov.il", doneWhen: "policies shown", commit: false }] },
    ])
    await loop.acceptMission("Check my insurance")
    const id = loop.pendingCredential!.id
    await loop.saveCredentials(id, [
      { label: "ID number", secret: false, value: "123456789" },
      { label: "Password", secret: true, value: "pa55" },
    ])
    expect(vault.descriptions()).toEqual(["Har HaBituach ID number", "Har HaBituach Password"])
    expect(JSON.stringify(events)).not.toContain("pa55")
    expect(JSON.stringify(events)).not.toContain("123456789")
    expect(events.some((event) => event.type === "credential_request" && event.request === null)).toBe(true)
    expect(loop.pendingCredential).toBeNull()
  })

  it("skips and says what it will do instead", async () => {
    const { loop, events } = await loopWithPlanner([
      { type: "credentials", text: "I need to sign in.", draft },
      { type: "plan", end: "public quotes listed", outcome: "read", steps: [{ id: "s1", text: "Read public quotes", site: "harb.cma.gov.il", doneWhen: "quotes shown", commit: false }] },
    ])
    await loop.acceptMission("Check my insurance")
    await loop.skipCredentials(loop.pendingCredential!.id)
    expect(events.some((event) => event.type === "message" && event.text.startsWith("Sign-in skipped"))).toBe(true)
    expect(loop.pendingCredential).toBeNull()
  })

  it("ignores a save for a request that is not pending", async () => {
    const { loop, vault } = await loopWithPlanner([{ type: "credentials", text: "I need to sign in.", draft }])
    await loop.acceptMission("Check my insurance")
    await loop.saveCredentials("cr-wrong", [{ label: "Password", secret: true, value: "x" }])
    expect(vault.descriptions()).toEqual([])
  })
})
```

Build `loopWithPlanner(results)` next to the existing loop factory: a planner whose `plan()` and `converse()` return `results` in order, a real `Vault` in a temp dir, and an `events` array filled by `emit`.

- [ ] **Step 3: Run them and confirm they fail**

Run: `npx vitest run test/loop.test.ts -t "sign-in card"`
Expected: FAIL.

- [ ] **Step 4: Add the event and the state.** In `src/agent/loop.ts`:

```ts
import { credentialForMissing, withRequestId, type CredentialDraft, type CredentialRequest } from "../vault/credential-request.js"
import { SIGN_IN_SAVED, SIGN_IN_SAVED_ROW, SIGN_IN_SKIPPED } from "../config.js"
```

Add to the `LoopEvent` union:

```ts
  | { type: "credential_request"; request: CredentialRequest | null }
```

Add a public field on the class, next to `mission`:

```ts
  pendingCredential: CredentialRequest | null = null
```

- [ ] **Step 5: Add the three methods** next to `ask()`:

```ts
  /** Says why, shows the sign-in card, and waits. Nothing else runs until the person saves or skips. */
  private requestCredentials(text: string, request: CredentialRequest): void {
    if (!this.mission) return
    if (text.trim()) this.say(text)
    this.pendingCredential = request
    this.mission = { ...this.mission, status: "waiting_on_user", question: request.purpose, questionReason: "secret" }
    this.deps.emit({ type: "credential_request", request })
    this.deps.emit({ type: "status", status: "waiting_on_user" })
    void this.trace("ask", { question: "credentials", reason: "secret", site: request.domain, fields: request.fields.map((field) => field.label) })
  }

  async saveCredentials(requestId: string, fields: Array<{ label: string; secret: boolean; value: string }>): Promise<void> {
    const request = this.pendingCredential
    if (!request || request.id !== requestId || !this.mission) return
    const kept = fields.filter((field) => field.label.trim() && field.value !== "")
    if (kept.length === 0) return
    await this.deps.vault.upsert({
      name: request.site,
      website: request.domain,
      purpose: request.purpose,
      usedBy: this.mission.request.slice(0, 60),
      fields: kept,
    })
    this.pendingCredential = null
    this.deps.emit({ type: "credential_request", request: null })
    this.deps.emit({ type: "message", role: "agent", text: SIGN_IN_SAVED_ROW(request.site, kept.length) })
    this.notes.push(`Sign-in details for ${request.site} are saved. Use fill_detail with: ${kept.map((field) => `"${request.site} ${field.label}"`).join(", ")}.`)
    this.say(SIGN_IN_SAVED(request.site))
    await this.continueAfterCard()
  }

  async skipCredentials(requestId: string): Promise<void> {
    const request = this.pendingCredential
    if (!request || request.id !== requestId || !this.mission) return
    this.pendingCredential = null
    this.deps.emit({ type: "credential_request", request: null })
    this.notes.push(`The person skipped signing in to ${request.site}. Continue without signing in, or ask what to do if nothing is possible without it.`)
    this.say(SIGN_IN_SKIPPED)
    await this.continueAfterCard()
  }

  /** Before a plan exists, plan again with the new thread; otherwise pick up the live mission. */
  private async continueAfterCard(): Promise<void> {
    if (!this.mission) return
    if (this.mission.steps.length === 0) {
      await this.occupy(() => this.startBody(this.mission!.request))
      return
    }
    this.mission = { ...this.mission, status: "running", question: null, questionReason: null }
    this.deps.emit({ type: "status", status: "running" })
    await this.resume()
  }
```

If `this.notes` is reset inside `startBody`, keep the note for the re-plan: in `continueAfterCard`, copy `const keep = [...this.notes]` before calling `startBody` and push `keep` back right after `startBody`'s reset. Look at `startBody` (it sets `this.notes = []`) and move the copy-back to just after that line, through a private field `carryNotes: string[]` that `startBody` reads once and clears.

- [ ] **Step 6: Route the planner results to it.** In both plan sites (the `if (planned.type === "ask")` blocks near lines 548 and 596), add before them:

```ts
    if (planned.type === "credentials") {
      this.requestCredentials(planned.text, withRequestId(planned.draft))
      return
    }
```

In the steer `switch`, add a case before `default`:

```ts
      case "credentials": {
        this.requestCredentials(steer.text, withRequestId(steer.draft))
        return "idle"
      }
```

- [ ] **Step 7: Use the card for a missing detail too.** In the `fill_detail` branch (`status.status === "missing"`) and in the `ask_failed_detail` policy branch, replace the `this.ask(\`${MISSING_DETAIL_PREFIX}...\`, "secret")` call with:

```ts
          this.requestCredentials(
            `${MISSING_DETAIL_PREFIX}${action.description}.`,
            credentialForMissing(action.description, url, this.currentStepText() || this.mission.request),
          )
          return true
```

`currentStepText()` is a small helper: `return this.mission?.steps.find((step) => step.status !== "done")?.text ?? ""`. In the policy branch, `action` may not be a `fill_detail`, so use `action.type === "fill_detail" ? action.description : "that field"`, as the current code does.

- [ ] **Step 8: Run the tests**

Run: `npx vitest run test/loop.test.ts test/steer.test.ts && npx tsc --noEmit -p .`
Expected: PASS, including the B2 test "does not fill a saved login on a different site".

- [ ] **Step 9: Commit B4 and B5 together**

```bash
git add src/agent/planner.ts src/agent/loop.ts src/config.ts test/steer.test.ts test/loop.test.ts
git commit -m "Ask for sign-in details with a card in chat and continue once they are saved."
```

### Task B6: Server messages

**Files:**
- Modify: `src/chat/server.ts`
- Test: `test/socket-contract.test.ts` (existing; it checks every emitted literal against the contract)

- [ ] **Step 1: List logins, not strings.** Change `vaultState`:

```ts
function vaultState(): { type: "vault"; items: VaultEntryView[] } {
  return { type: "vault", items: vault.list() }
}
```

and import `type VaultEntryView` from `../vault/vault.js`.

- [ ] **Step 2: Resend a pending card on connect.** In the connection handler, after the `plan` send:

```ts
  if (loop.pendingCredential) send(socket, { type: "credential_request", request: loop.pendingCredential })
```

- [ ] **Step 3: Add the handlers** in `onMessage`, after the `vault_remove` block. Extend the `event` type with `id?: string; fieldId?: string; name?: string; website?: string; fields?: unknown; requestId?: string`.

```ts
  if (event.type === "vault_upsert" && typeof event.name === "string" && typeof event.website === "string" && Array.isArray(event.fields)) {
    try {
      await vault.upsert({
        id: typeof event.id === "string" ? event.id : undefined,
        name: event.name,
        website: event.website,
        fields: readFields(event.fields),
      })
      broadcast(vaultState())
      send(socket, { type: "vault_result", ok: true, message: "Saved." })
    } catch (error) {
      send(socket, { type: "vault_result", ok: false, message: error instanceof Error ? error.message : "Not saved." })
    }
    return
  }
  if (event.type === "vault_delete" && typeof event.id === "string") {
    const ok = await vault.delete(event.id)
    broadcast(vaultState())
    send(socket, { type: "vault_result", ok, message: ok ? "Removed." : "Not found." })
    return
  }
  if (event.type === "vault_reveal" && typeof event.id === "string" && typeof event.fieldId === "string") {
    const value = vault.reveal(event.id, event.fieldId)
    if (value !== null) send(socket, { type: "vault_reveal", id: event.id, fieldId: event.fieldId, value })
    return
  }
  if (event.type === "credential_save" && typeof event.requestId === "string" && Array.isArray(event.fields)) {
    await loop.saveCredentials(
      event.requestId,
      readFields(event.fields).map((field) => ({ label: field.label, secret: field.secret, value: field.value ?? "" })),
    )
    broadcast(vaultState())
    return
  }
  if (event.type === "credential_skip" && typeof event.requestId === "string") {
    await loop.skipCredentials(event.requestId)
    return
  }
```

and the helper, at module level:

```ts
function readFields(raw: unknown[]): VaultFieldInput[] {
  return raw
    .map((item) => (item && typeof item === "object" ? (item as Record<string, unknown>) : {}))
    .map((item) => ({
      id: typeof item.id === "string" ? item.id : undefined,
      label: typeof item.label === "string" ? item.label : "",
      secret: item.secret === true,
      value: typeof item.value === "string" ? item.value : undefined,
    }))
    .filter((field) => field.label.trim())
    .slice(0, 12)
}
```

Import `type VaultFieldInput` as well. Values from `credential_save` and `vault_upsert` must never go to `conversation`, `trace` or the log; these handlers only call `vault` and `loop`.

- [ ] **Step 4: Run the full house checks**

Run: `npx vitest run && npx tsc --noEmit -p . && npm run lanes`
Expected: all pass. The contract test passes only once Phase A is merged into this branch's base. Until then, rebase this branch on `contract/vault-logins`.

- [ ] **Step 5: Commit, update certificate, open house PR**

```bash
git add src/chat/server.ts
git commit -m "Serve vault logins, reveal, and the sign-in card over the socket."
```

Set the certificate House row to the PR number and note: still accepts `vault_save` / `vault_remove`; `vault.items` are login objects; pending card resent on connect. Stop — do not merge.

### Task B7: Live check

- [ ] **Step 1:** Restart the house from this worktree with the main checkout's data (launch entry `opero-house-vault-fix`, pointed at this worktree), and keep the page from Phase C running on 8798.
- [ ] **Step 2:** In chat, send: `תבדוק את הביטוחים שלי בהר הביטוח`. Expected: one agent message saying why, then a `credential_request` with a non-empty purpose. Check with a socket client:

```bash
node -e 'const ws=new WebSocket("ws://127.0.0.1:8787");ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.type==="credential_request")console.log(JSON.stringify(m))}'
```

- [ ] **Step 3:** Confirm that `data/vault.json` holds only ciphertext after a save: `grep -c "pa55" data/vault.json` prints `0`.

---

## Phase C: Page pull request

### Task C1: Labels

**Files:**
- Modify: `frontend/labels.js` (both `en` and `he` objects; `frontend/test/page.test.ts` already enforces the same keys)

- [ ] **Step 1: Add these keys** to `en`:

```js
    signInTitle: "Sign-in details for {site}",
    usedFor: "Used for",
    fieldName: "Field",
    fieldValue: "Value",
    addField: "Add field",
    removeField: "Remove field",
    showValue: "Show",
    hideValue: "Hide",
    signInSecurity: "Saved encrypted in your Vault. Only you can see it, the agent uses it only on {domain}, and you can edit or delete it any time.",
    saveToVault: "Save to Vault",
    notNow: "Not now",
    savedToVault: "Saved to your Vault",
    editInVault: "Edit in Vault",
    signInSkipped: "Sign-in skipped",
    addDetails: "Add details",
    waitingSignIn: "Waiting for your sign-in details",
    vaultSubline: "The sign-in details your agents use on your behalf.",
    addLogin: "Add login",
    newLogin: "New login",
    trustEncrypted: "Encrypted",
    trustEncryptedBody: "Every value is encrypted before it is saved.",
    trustOneSite: "One site each",
    trustOneSiteBody: "A login is used only on its own website.",
    trustLogged: "Every use logged",
    trustLoggedBody: "You can see when an agent last used it.",
    vaultSearch: "Search by name or website",
    loginName: "Name",
    loginWebsite: "Website",
    fields: "Fields",
    edit: "Edit",
    deleteLogin: "Delete",
    deleteConfirm: "Delete this login? {agent} will ask you again next time it needs it.",
    keep: "Keep",
    cancel: "Cancel",
    saveChanges: "Save changes",
    changesEncrypted: "Changes are saved encrypted.",
    lastUsed: "Last used {when}",
    neverUsed: "Not used yet",
    usedBy: "Used by {agent}",
```

and to `he`:

```js
    signInTitle: "פרטי התחברות ל{site}",
    usedFor: "משמש ל",
    fieldName: "שדה",
    fieldValue: "ערך",
    addField: "הוספת שדה",
    removeField: "הסרת שדה",
    showValue: "הצגה",
    hideValue: "הסתרה",
    signInSecurity: "נשמר מוצפן בכספת שלכם. רק אתם רואים אותו, הסוכן משתמש בו רק ב־{domain}, ואפשר לערוך או למחוק בכל רגע.",
    saveToVault: "שמירה בכספת",
    notNow: "לא עכשיו",
    savedToVault: "נשמר בכספת שלכם",
    editInVault: "עריכה בכספת",
    signInSkipped: "דילגתם על ההתחברות",
    addDetails: "הוספת פרטים",
    waitingSignIn: "מחכה לפרטי ההתחברות שלכם",
    vaultSubline: "פרטי ההתחברות שהסוכנים משתמשים בהם בשמכם.",
    addLogin: "הוספת התחברות",
    newLogin: "התחברות חדשה",
    trustEncrypted: "מוצפן",
    trustEncryptedBody: "כל ערך מוצפן לפני שהוא נשמר.",
    trustOneSite: "אתר אחד לכל פרט",
    trustOneSiteBody: "פרטי התחברות משמשים רק באתר שלהם.",
    trustLogged: "כל שימוש נרשם",
    trustLoggedBody: "אפשר לראות מתי סוכן השתמש בהם לאחרונה.",
    vaultSearch: "חיפוש לפי שם או אתר",
    loginName: "שם",
    loginWebsite: "אתר",
    fields: "שדות",
    edit: "עריכה",
    deleteLogin: "מחיקה",
    deleteConfirm: "למחוק את ההתחברות? {agent} יבקש אותה שוב בפעם הבאה שיצטרך.",
    keep: "השארה",
    cancel: "ביטול",
    saveChanges: "שמירת שינויים",
    changesEncrypted: "השינויים נשמרים מוצפנים.",
    lastUsed: "שימוש אחרון {when}",
    neverUsed: "עדיין לא בשימוש",
    usedBy: "בשימוש של {agent}",
```

Remove `vaultAdd` and `vaultNeeded` from both objects: the card replaces the "Add to vault" button.

- [ ] **Step 2:** Run `npm test --prefix frontend`. Expected: label parity passes.

### Task C2: Field rows, shared by the card and the Vault editor

**Files:**
- Modify: `frontend/index.html` (script and styles)

- [ ] **Step 1: Add the styles** next to the existing `.vault-*` rules (and delete those, together with the overlay markup `#vault-overlay`):

```css
      .field-rows { display: grid; gap: 8px; }
      .field-row { display: flex; gap: 8px; align-items: center; }
      .field-row .f-name { width: 112px; flex-shrink: 0; font-size: 13px; font-weight: 600; }
      .field-row .f-value-wrap { position: relative; flex: 1; min-width: 0; }
      .field-row input { width: 100%; height: 44px; border: 1px solid var(--border-strong); border-radius: 12px; padding-inline: 12px; background: var(--surface); }
      .field-row .f-value-wrap input { padding-inline-end: 44px; }
      .field-row .f-eye { position: absolute; inset-inline-end: 4px; inset-block-start: 4px; width: 36px; height: 36px; border: 0; background: none; color: var(--text-2); }
      .field-row .f-remove { width: 44px; height: 44px; flex-shrink: 0; border-radius: 12px; border: 1px solid var(--border-strong); background: var(--surface); color: var(--navy); }
      .field-row .f-remove:disabled { color: var(--text-3); background: var(--surface-2); }
      .add-field { align-self: flex-start; height: 36px; padding: 0 14px; border-radius: 999px; border: 1.5px dashed var(--border-strong); background: none; color: var(--navy); font-weight: 600; }
      .secure-note { display: flex; gap: 8px; align-items: flex-start; color: var(--text-2); font-size: 13px; }
```

- [ ] **Step 2: Add the builder** to the script, above `function add(role, text)`:

```js
      const EYE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>'
      const SHIELD = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/></svg>'

      /** Editable rows of { id?, label, secret, value? }. onReveal(fieldId) fills a saved secret on demand. */
      function fieldRows(initial, { nameWidth = 112, onReveal } = {}) {
        const wrap = document.createElement("div")
        wrap.className = "field-rows"
        const list = document.createElement("div")
        list.className = "field-rows"
        const addButton = document.createElement("button")
        addButton.type = "button"
        addButton.className = "add-field"
        addButton.textContent = "+ " + labels.addField
        const sync = () => {
          const rows = list.querySelectorAll(".field-row")
          rows.forEach((row) => { row.querySelector(".f-remove").disabled = rows.length === 1 })
        }
        const addRow = (field) => {
          const row = document.createElement("div")
          row.className = "field-row"
          if (field.id) row.dataset.id = field.id
          row.dataset.secret = field.secret ? "1" : "0"
          const name = document.createElement("input")
          name.className = "f-name"
          name.style.width = nameWidth + "px"
          name.value = field.label || ""
          name.setAttribute("aria-label", labels.fieldName)
          const valueWrap = document.createElement("div")
          valueWrap.className = "f-value-wrap"
          const value = document.createElement("input")
          value.type = field.secret ? "password" : "text"
          value.autocomplete = "off"
          value.spellcheck = false
          value.value = field.value || ""
          if (field.id && field.secret && !field.value) value.placeholder = "••••••••••"
          value.setAttribute("aria-label", (field.label || labels.fieldValue))
          name.addEventListener("input", () => value.setAttribute("aria-label", name.value || labels.fieldValue))
          valueWrap.append(value)
          if (field.secret) {
            const eye = document.createElement("button")
            eye.type = "button"
            eye.className = "f-eye"
            eye.innerHTML = EYE
            eye.setAttribute("aria-label", labels.showValue)
            eye.addEventListener("click", () => {
              const showing = value.type === "text"
              if (!showing && !value.value && field.id && onReveal) onReveal(field.id, (revealed) => { value.value = revealed })
              value.type = showing ? "password" : "text"
              eye.setAttribute("aria-label", showing ? labels.showValue : labels.hideValue)
            })
            valueWrap.append(eye)
          }
          const remove = document.createElement("button")
          remove.type = "button"
          remove.className = "f-remove"
          remove.textContent = "−"
          remove.setAttribute("aria-label", labels.removeField)
          remove.addEventListener("click", () => { row.remove(); sync() })
          row.append(name, valueWrap, remove)
          list.append(row)
          sync()
          return row
        }
        for (const field of initial.length ? initial : [{ label: "", secret: false }]) addRow(field)
        addButton.addEventListener("click", () => addRow({ label: "", secret: false }).querySelector(".f-name").focus())
        wrap.append(list, addButton)
        return {
          element: wrap,
          read: () => [...list.querySelectorAll(".field-row")].map((row) => {
            const inputs = row.querySelectorAll("input")
            const out = { label: inputs[0].value.trim(), secret: row.dataset.secret === "1" || inputs[1].type === "password" }
            if (row.dataset.id) out.id = row.dataset.id
            if (inputs[1].value !== "") out.value = inputs[1].value
            return out
          }).filter((field) => field.label),
          firstEmpty: () => [...list.querySelectorAll("input")].find((input) => !input.value && !input.placeholder),
        }
      }

      function fill(template, values) {
        return Object.entries(values).reduce((text, [key, value]) => text.split("{" + key + "}").join(value), template || "")
      }
```

- [ ] **Step 3:** Run `npm test --prefix frontend`. Expected: PASS. No new `send` types yet.

### Task C3: The sign-in card in chat

**Files:**
- Modify: `frontend/index.html`
- Test: `frontend/test/page.test.ts`

- [ ] **Step 1: Write the failing page test.** Append to `frontend/test/page.test.ts`, following the file's pattern of reading `index.html` as text:

```ts
it("sends the sign-in card and vault messages that the contract defines", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8")
  for (const type of ["credential_save", "credential_skip", "vault_upsert", "vault_delete", "vault_reveal"]) {
    expect(html).toContain(`type: "${type}"`)
  }
  expect(html).toContain('message.type === "credential_request"')
})
```

The existing contract test also fails if any of these `send` types is missing from `socket-contract.json`. That is why Phase A merges first.

- [ ] **Step 2: Run it and confirm it fails**

Run: `npm test --prefix frontend`
Expected: FAIL on `credential_save`.

- [ ] **Step 3: Add the card styles:**

```css
      .signin-card { align-self: stretch; display: grid; gap: 16px; padding: 20px; background: var(--surface); border: 1.5px solid var(--navy); border-radius: 20px; box-shadow: 0 8px 24px rgba(41, 55, 84, 0.08); }
      .signin-head { display: flex; gap: 12px; align-items: center; }
      .signin-head .tile { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; background: var(--teal-tint, #E6F9F7); color: var(--navy); }
      .signin-head h3 { margin: 0; font-size: 15px; }
      .signin-head p { margin: 0; color: var(--text-2); font-size: 13px; }
      .used-for { background: var(--bg); border-radius: 12px; padding: 10px 12px; font-size: 14px; }
      .used-for b { display: block; font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-2); margin-block-end: 2px; }
      .signin-row { align-self: stretch; display: flex; gap: 12px; align-items: center; padding: 12px 16px; border-radius: 16px; background: var(--surface); border: 1px solid var(--border); }
      .signin-row.skipped { border-style: dashed; background: none; }
      .signin-row .grow { flex: 1; min-width: 0; }
      .signin-row small { display: block; color: var(--text-2); }
```

- [ ] **Step 4: Add the card code** to the script, below `fieldRows`:

```js
      let credentialCard = null
      const LOCK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'

      function showCredentialCard(request) {
        if (credentialCard) credentialCard.remove()
        credentialCard = null
        if (!request) return
        const form = document.createElement("form")
        form.className = "signin-card"
        form.dataset.requestId = request.id
        const head = document.createElement("div")
        head.className = "signin-head"
        head.innerHTML = '<span class="tile">' + LOCK + "</span>"
        const titles = document.createElement("div")
        const h = document.createElement("h3")
        h.textContent = fill(labels.signInTitle, { site: request.site })
        const sub = document.createElement("p")
        sub.textContent = request.domain + (request.portal ? " · " + request.portal : "")
        titles.append(h, sub)
        head.append(titles)
        const usedFor = document.createElement("div")
        usedFor.className = "used-for"
        const usedLabel = document.createElement("b")
        usedLabel.textContent = labels.usedFor
        usedFor.append(usedLabel, document.createTextNode(request.purpose))
        const rows = fieldRows(request.fields)
        const note = document.createElement("p")
        note.className = "secure-note"
        note.innerHTML = SHIELD
        note.append(document.createTextNode(fill(labels.signInSecurity, { domain: request.domain })))
        const actions = document.createElement("div")
        actions.className = "row"
        const save = document.createElement("button")
        save.type = "submit"
        save.className = "btn primary"
        save.textContent = labels.saveToVault
        const skip = document.createElement("button")
        skip.type = "button"
        skip.className = "btn"
        skip.textContent = labels.notNow
        actions.append(save, skip)
        form.append(head, usedFor, rows.element, note, actions)
        form.addEventListener("submit", (event) => {
          event.preventDefault()
          const fields = rows.read().filter((field) => field.value)
          if (fields.length === 0) { (rows.firstEmpty() || form.querySelector("input")).focus(); return }
          send({ type: "credential_save", requestId: request.id, fields })
          collapseCredential(form, "saved", request, fields.length)
        })
        skip.addEventListener("click", () => {
          send({ type: "credential_skip", requestId: request.id })
          collapseCredential(form, "skipped", request, 0)
        })
        thread.append(form)
        thread.scrollTop = thread.scrollHeight
        credentialCard = form
        $("#panel-status").textContent = labels.waitingSignIn
        if (panel.hidden) setPanel(true)
        selectTab("chat")
        ;(rows.firstEmpty() || form.querySelector("input")).focus()
      }

      function collapseCredential(form, state, request, count) {
        const row = document.createElement("div")
        row.className = "signin-row" + (state === "skipped" ? " skipped" : "")
        const grow = document.createElement("div")
        grow.className = "grow"
        const strong = document.createElement("strong")
        strong.textContent = state === "saved" ? labels.savedToVault : labels.signInSkipped
        grow.append(strong)
        if (state === "saved") {
          const small = document.createElement("small")
          small.textContent = request.site + " · " + count
          grow.append(small)
        }
        const action = document.createElement("a")
        action.className = "btn"
        action.href = "#vault"
        action.textContent = state === "saved" ? labels.editInVault : labels.addDetails
        if (state === "skipped") {
          action.addEventListener("click", () => {
            vaultPrefill = { name: request.site, website: request.domain, fields: request.fields }
          })
        }
        row.append(grow, action)
        form.replaceWith(row)
        if (credentialCard === form) credentialCard = null
      }
```

After a skip, the house has already cleared the request, so "Add details" can't reopen the same card. Instead it opens the Vault with a new login prefilled with the site, the domain and the requested fields (see C4). The agent picks the login up the next time it needs it.

- [ ] **Step 5: Handle the socket message.** In the message handler, after the `question` block:

```js
        if (message.type === "credential_request") showCredentialCard(message.request)
```

Also delete the `addVaultAction` / `vaultButton` / `missingDetail` helpers and their calls added earlier. The card replaces them.

- [ ] **Step 6:** Run `npm test --prefix frontend`. Expected: the card part of the new test passes. The `vault_*` sends still fail until C4.

### Task C4: The Vault screen

**Files:**
- Modify: `frontend/index.html`

- [ ] **Step 1: Header and route.** Change the header vault button to a link: `<a class="lang-btn vault-btn" id="vault-open" href="#vault">…lock…<span id="vault-open-text">Vault</span></a>`. Set `aria-current="page"` on it while the route is `#vault`. In `route()`, add `#vault` as a third view: show `#view-vault`, hide the home and workspace views, set the breadcrumb to `Home / Vault`, and `send({ type: "vault_list" })` on entry.

- [ ] **Step 2: Markup.** Add after `#view-home`:

```html
      <main class="vault-page" id="view-vault" hidden>
        <div class="vault-inner">
          <div class="title-row">
            <div>
              <h1 id="vault-title" data-l="vaultTitle">Vault</h1>
              <p class="muted" data-l="vaultSubline">The sign-in details your agents use on your behalf.</p>
            </div>
            <button class="btn primary" id="vault-add" type="button" data-l="addLogin">Add login</button>
          </div>
          <section class="trust-band" aria-label="Vault">
            <div><strong data-l="trustEncrypted">Encrypted</strong><p data-l="trustEncryptedBody"></p></div>
            <div><strong data-l="trustOneSite">One site each</strong><p data-l="trustOneSiteBody"></p></div>
            <div><strong data-l="trustLogged">Every use logged</strong><p data-l="trustLoggedBody"></p></div>
          </section>
          <label class="search-pill"><span class="sr-only" data-l="vaultSearch">Search</span><input id="vault-search" type="search" /></label>
          <div class="vault-msg" id="vault-msg" role="status"></div>
          <div class="vault-entries" id="vault-entries"></div>
        </div>
      </main>
```

Styles: `.vault-inner { max-width: 960px; margin: 0 auto; padding: 48px 24px; display: grid; gap: 28px; }`, `.trust-band { background: var(--navy); color: #fff; border-radius: 24px; padding: 24px; display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; }`, `.trust-band p { color: #C9D2E3; margin: 4px 0 0; }`, `.search-pill input { width: 100%; height: 48px; border-radius: 999px; border: 1px solid var(--border-strong); padding-inline: 20px; }`, `.entry { background: var(--surface); border: 1px solid var(--border); border-radius: 20px; padding: 20px; display: grid; gap: 14px; }`, `.entry.editing { border: 1.5px solid var(--navy); }`, `.entry-top { display: flex; gap: 12px; align-items: center; }`, `.entry-tile { width: 44px; height: 44px; border-radius: 12px; background: var(--surface-2); display: grid; place-items: center; font-weight: 700; }`, `.entry-strip { background: var(--bg); border-radius: 12px; padding: 10px 12px; font-size: 14px; display: flex; flex-wrap: wrap; gap: 4px 16px; }`, `.entry dl { display: grid; grid-template-columns: 150px 1fr; gap: 8px 12px; margin: 0; }`, `.entry dt { color: var(--text-2); }`, `.entry dd { margin: 0; font-size: 15px; font-weight: 500; }`, `.confirm-strip { background: #FCE8E6; color: #8C1D18; border-radius: 12px; padding: 12px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }`, `.btn.danger { background: #B3261E; color: #fff; border-color: #B3261E; }`, and at `max-width: 960px` `.entry dl { grid-template-columns: 1fr; }`.

- [ ] **Step 3: Rendering.** Replace `renderVault()` and the old overlay listeners with:

```js
      let vaultItems = []
      let vaultEditing = null
      let vaultPrefill = null
      const revealWaiters = new Map()

      function revealField(id, fieldId, done) {
        revealWaiters.set(id + "/" + fieldId, done)
        send({ type: "vault_reveal", id, fieldId })
      }

      function renderVault() {
        const box = $("#vault-entries")
        box.replaceChildren()
        const query = $("#vault-search").value.trim().toLowerCase()
        if (vaultEditing === "new") box.append(entryEditor(vaultPrefill || { name: "", website: "", fields: [{ label: "", secret: false }] }, true))
        const shown = vaultItems.filter((item) => !query || item.name.toLowerCase().includes(query) || item.website.toLowerCase().includes(query))
        if (shown.length === 0 && vaultEditing !== "new") {
          const empty = document.createElement("p")
          empty.className = "muted"
          empty.textContent = labels.vaultEmpty
          box.append(empty)
        }
        for (const item of shown) box.append(vaultEditing === item.id ? entryEditor(item, false) : entryView(item))
      }

      function entryView(item) {
        const card = document.createElement("article")
        card.className = "entry"
        const top = document.createElement("div")
        top.className = "entry-top"
        const tile = document.createElement("span")
        tile.className = "entry-tile"
        tile.textContent = (item.name || "?").slice(0, 1).toUpperCase()
        const names = document.createElement("div")
        names.className = "grow"
        const name = document.createElement("strong")
        name.textContent = item.name
        const site = document.createElement("small")
        site.textContent = item.website
        names.append(name, document.createElement("br"), site)
        const edit = document.createElement("button")
        edit.type = "button"
        edit.className = "btn"
        edit.textContent = labels.edit
        edit.addEventListener("click", () => { vaultEditing = item.id; renderVault() })
        const trash = document.createElement("button")
        trash.type = "button"
        trash.className = "btn icon"
        trash.setAttribute("aria-label", labels.deleteLogin)
        trash.textContent = "🗑"
        top.append(tile, names, edit, trash)
        card.append(top)
        if (item.purpose || item.usedBy) {
          const strip = document.createElement("div")
          strip.className = "entry-strip"
          if (item.purpose) strip.append(Object.assign(document.createElement("span"), { textContent: labels.usedFor + ": " + item.purpose }))
          if (item.usedBy) strip.append(Object.assign(document.createElement("span"), { textContent: fill(labels.usedBy, { agent: item.usedBy }) }))
          card.append(strip)
        }
        const dl = document.createElement("dl")
        for (const field of item.fields) {
          const dt = document.createElement("dt")
          dt.textContent = field.label
          const dd = document.createElement("dd")
          if (field.secret) {
            const value = document.createElement("span")
            value.textContent = "••••••••••"
            const eye = document.createElement("button")
            eye.type = "button"
            eye.className = "f-eye"
            eye.innerHTML = EYE
            eye.setAttribute("aria-label", labels.showValue)
            let shown = false
            eye.addEventListener("click", () => {
              if (shown) { value.textContent = "••••••••••"; shown = false; eye.setAttribute("aria-label", labels.showValue); return }
              revealField(item.id, field.id, (revealed) => { value.textContent = revealed; shown = true; eye.setAttribute("aria-label", labels.hideValue) })
            })
            dd.append(value, eye)
          } else dd.textContent = field.value || ""
          dl.append(dt, dd)
        }
        card.append(dl)
        const foot = document.createElement("small")
        foot.className = "muted"
        foot.textContent = item.lastUsedAt
          ? fill(labels.lastUsed, { when: new Date(item.lastUsedAt).toLocaleString(language === "he" ? "he-IL" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) })
          : labels.neverUsed
        card.append(foot)
        trash.addEventListener("click", () => {
          if (card.querySelector(".confirm-strip")) return
          const strip = document.createElement("div")
          strip.className = "confirm-strip"
          strip.append(document.createTextNode(fill(labels.deleteConfirm, { agent: item.usedBy || "Opero" })))
          const yes = document.createElement("button")
          yes.type = "button"
          yes.className = "btn danger"
          yes.textContent = labels.deleteLogin
          yes.addEventListener("click", () => send({ type: "vault_delete", id: item.id }))
          const no = document.createElement("button")
          no.type = "button"
          no.className = "btn"
          no.textContent = labels.keep
          no.addEventListener("click", () => strip.remove())
          strip.append(yes, no)
          card.append(strip)
        })
        return card
      }

      function entryEditor(item, isNew) {
        const card = document.createElement("form")
        card.className = "entry editing"
        const title = document.createElement("h2")
        title.textContent = isNew ? labels.newLogin : item.name
        const pair = document.createElement("div")
        pair.className = "row"
        const nameInput = Object.assign(document.createElement("input"), { value: item.name || "" })
        nameInput.setAttribute("aria-label", labels.loginName)
        nameInput.placeholder = labels.loginName
        const siteInput = Object.assign(document.createElement("input"), { value: item.website || "" })
        siteInput.setAttribute("aria-label", labels.loginWebsite)
        siteInput.placeholder = labels.loginWebsite
        pair.append(nameInput, siteInput)
        const fieldsLabel = document.createElement("strong")
        fieldsLabel.textContent = labels.fields
        const rows = fieldRows(item.fields, { nameWidth: 170, onReveal: (fieldId, done) => revealField(item.id, fieldId, done) })
        const foot = document.createElement("div")
        foot.className = "row"
        const note = document.createElement("span")
        note.className = "secure-note"
        note.innerHTML = SHIELD
        note.append(document.createTextNode(labels.changesEncrypted))
        const cancel = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: labels.cancel })
        cancel.addEventListener("click", () => { vaultEditing = null; vaultPrefill = null; renderVault() })
        const save = Object.assign(document.createElement("button"), { type: "submit", className: "btn primary", textContent: labels.saveChanges })
        foot.append(note, cancel, save)
        card.append(title, pair, fieldsLabel, rows.element, foot)
        card.addEventListener("submit", (event) => {
          event.preventDefault()
          send({ type: "vault_upsert", ...(isNew ? {} : { id: item.id }), name: nameInput.value.trim(), website: siteInput.value.trim(), fields: rows.read() })
        })
        setTimeout(() => (isNew ? nameInput : rows.firstEmpty() || nameInput).focus(), 0)
        return card
      }

      $("#vault-add").addEventListener("click", () => { vaultEditing = "new"; renderVault() })
      $("#vault-search").addEventListener("input", renderVault)
```

Keep every `send` a literal `send({ type: "..." ... })`: the contract test parses literal calls only.

- [ ] **Step 4: Socket handling.** Replace the old `vault` / `vault_result` blocks with:

```js
        if (message.type === "vault") {
          vaultItems = Array.isArray(message.items) ? message.items.filter((item) => item && typeof item === "object") : []
          renderVault()
        }
        if (message.type === "vault_result") {
          $("#vault-msg").className = "vault-msg " + (message.ok ? "ok" : "err")
          $("#vault-msg").textContent = message.message || ""
          if (message.ok) { vaultEditing = null; vaultPrefill = null; renderVault() }
        }
        if (message.type === "vault_reveal") {
          const done = revealWaiters.get(message.id + "/" + message.fieldId)
          revealWaiters.delete(message.id + "/" + message.fieldId)
          if (done) done(message.value)
        }
```

When the route enters `#vault` with `vaultPrefill` set (from the skipped row), set `vaultEditing = "new"` before `renderVault()`.

- [ ] **Step 5: Labels.** In `applyLabels`, remove the lines for the deleted overlay (`#vault-body`, `#vault-save`, `#vault-close`, `vaultDescription`, `vaultValue`), keep `#vault-open-text`, and set `$("#vault-search").placeholder = text.vaultSearch`. `[data-l]` elements update through the existing loop.

- [ ] **Step 6: Run the checks**

Run: `npm test --prefix frontend && npm run lanes`
Expected: PASS, page-only diff.

- [ ] **Step 7: Commit C1–C4, update certificate, open page PR**

```bash
git add frontend/index.html frontend/labels.js frontend/test/page.test.ts
git commit -m "Ask for sign-in details with a card in chat and add the Vault screen."
```

Set the certificate Page row to the PR number and note: sends `credential_save` / `credential_skip` / `vault_upsert` / `vault_delete` / `vault_reveal`; handles `credential_request` and login-shaped `vault`. Stop — do not merge.

### Task C5: Check it in the browser

- [ ] **Step 1:** With the Phase B house on 8787 and this page on 8798, open `http://localhost:8798/?r=1#insurance` and send `תבדוק את הביטוחים שלי בהר הביטוח`.
- [ ] **Step 2:** Expected: the agent's "why" message, then the card with a lock tile, "Sign-in details for …", the USED FOR box, Username and Password rows, a disabled minus button when only one row is left, "+ Add field", the shield note, and Save to Vault / Not now. The status line reads "Waiting for your sign-in details". Focus starts in the first empty field, and Enter submits.
- [ ] **Step 3:** Save test values. Expected: the card collapses to "Saved to your Vault · {site} · 2", and the agent says "Thanks. Signing in to {site} now". Open `#vault`: the login is listed with its purpose, the password masked, and the eye reveals it. Edit it: remove a row, add a row, Save changes. Delete: the red strip appears, and Delete removes the login.
- [ ] **Step 4:** Switch to English with the language button and repeat step 2's look: every label switches and the layout flips to left-to-right.
- [ ] **Step 5:** Narrow the pane to a phone width (`resize_window` preset `mobile`). The card fits the chat sheet, and the Vault's columns and trust band stack. Reset with preset `desktop`.

---

## What the backend still owes the Vault's promises (not in this plan)

- Encryption at rest: done (AES-256-GCM per field, key in `data/vault.key`).
- One site each: done for typing values (`siteMatches`). The browser agent's screenshots already mask vault values through `screenshotForModel(vault.values())`.
- Every use logged: this plan records `lastUsedAt` and traces the request. A full per-use log, and a fresh sign-in check before reveal, need a user account, which Opero Home does not have yet. Leave both as open questions in the page pull request.

---

## Self-review

1. **Spec coverage:** Sign-in card, Vault screen, encrypted fields, site scope, planner `credentials`, loop wait/save/skip, socket messages, EN/HE, parallel lanes, compatibility — each has a task with code.
2. **Placeholder scan:** No TBD / "similar to Task N" / test-without-code steps.
3. **Type consistency:** `CredentialDraft` / `CredentialRequest` / `VaultEntryView` / message types match across Phase A, B, and C.
