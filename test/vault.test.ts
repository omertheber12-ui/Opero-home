import { randomBytes } from "node:crypto"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { Vault, loadKey, transcript } from "../src/vault/vault.js"

const dirs: string[] = []
const vaults: Vault[] = []

function openVault(file: string, key: Buffer) {
  const vault = new Vault(file, key)
  vaults.push(vault)
  return vault
}

afterEach(async () => {
  await Promise.all(vaults.map((vault) => vault.whenIdle()))
  vaults.length = 0
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe("vault", () => {
  it("fills one matching detail and hides the value", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-vault-"))
    dirs.push(dir)
    const key = loadKey(randomBytes(32).toString("base64"))
    const vault = openVault(join(dir, "vault.json"), key)
    await vault.save("card number", "4242")
    const result = vault.fillDetail("Card number")
    expect(result).toEqual({ status: "filled" })
    expect(JSON.stringify(result)).not.toContain("4242")
    expect(transcript(["page", "4242"], ["4242"])).toBe("page\n[secret]")
  })

  it("refuses when two entries fit the same description", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-vault-"))
    dirs.push(dir)
    const key = loadKey(randomBytes(32).toString("base64"))
    const vault = openVault(join(dir, "vault.json"), key)
    await vault.save("card number", "4242")
    await vault.save("visa card number", "9999")
    expect(vault.fillDetail("Card number")).toEqual({ status: "missing" })
  })

  it("throws when the key is wrong", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-vault-"))
    dirs.push(dir)
    const file = join(dir, "vault.json")
    const vault = openVault(file, loadKey(randomBytes(32).toString("base64")))
    await vault.save("card number", "4242")
    const other = openVault(file, loadKey(randomBytes(32).toString("base64")))
    await expect(other.load()).rejects.toThrow()
  })

  it("lists descriptions without values and removes by description", async () => {
    const dir = await mkdtemp(join(tmpdir(), "opero-vault-"))
    dirs.push(dir)
    const vault = openVault(join(dir, "vault.json"), loadKey(randomBytes(32).toString("base64")))
    await vault.save("CNBC password", "secret-value")
    const listed = vault.descriptions()
    expect(listed).toEqual(["CNBC password"])
    expect(JSON.stringify(listed)).not.toContain("secret-value")
    expect(await vault.remove("CNBC password")).toBe(true)
    expect(vault.descriptions()).toEqual([])
  })
})

async function freshVault() {
  const dir = await mkdtemp(join(tmpdir(), "opero-vault-"))
  dirs.push(dir)
  const file = join(dir, "vault.json")
  const key = loadKey(randomBytes(32).toString("base64"))
  return { file, key, vault: openVault(file, key) }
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
    const { vault, file } = await freshVault()
    await vault.upsert({ name: "Har HaBituach", website: "harb.cma.gov.il", fields: [{ label: "Password", secret: true, value: "pa55" }] })
    expect(vault.readValue("Har HaBituach password", "https://harb.cma.gov.il/login")).toBe("pa55")
    expect(vault.readValue("Har HaBituach password", "https://evil.example/login")).toBeNull()
    expect(vault.fillDetail("Har HaBituach password", "https://evil.example/login")).toEqual({ status: "missing" })
    expect(vault.list()[0]!.lastUsedAt).toBeTypeOf("number")
    const { readFile } = await import("node:fs/promises")
    await expect
      .poll(async () => {
        const saved = JSON.parse(await readFile(file, "utf8")) as { entries: Array<{ lastUsedAt: number | null }> }
        return typeof saved.entries[0]?.lastUsedAt
      })
      .toBe("number")
  })

  it("deletes a login by id", async () => {
    const { vault } = await freshVault()
    const id = await vault.upsert({ name: "Bank", website: "", fields: [{ label: "PIN", secret: true, value: "1" }] })
    expect(await vault.delete(id)).toBe(true)
    expect(vault.list()).toEqual([])
  })

  it("rejects upsert for an unknown login id", async () => {
    const { vault } = await freshVault()
    await expect(
      vault.upsert({
        id: "missing-login",
        name: "Bank",
        website: "bank.co.il",
        fields: [{ label: "Password", secret: true, value: "pa55" }],
      }),
    ).rejects.toThrow("Unknown login id.")
    expect(vault.list()).toEqual([])
  })

  it("keeps a stored field secret when an edit omits the value and sends secret false", async () => {
    const { vault } = await freshVault()
    const id = await vault.upsert({
      name: "Bank",
      website: "bank.co.il",
      fields: [{ label: "Password", secret: true, value: "pa55" }],
    })
    const fieldId = vault.list()[0]!.fields[0]!.id
    await vault.upsert({ id, name: "Bank", website: "bank.co.il", fields: [{ id: fieldId, label: "Password", secret: false }] })
    const [field] = vault.list()[0]!.fields
    expect(field?.secret).toBe(true)
    expect(field?.value).toBeUndefined()
    expect(vault.reveal(id, fieldId)).toBe("pa55")
  })

  it("keeps stable field ids after migrating a flat vault file", async () => {
    const { file, key } = await freshVault()
    const seeded = openVault(file, key)
    await seeded.save("CNBC password", "secret-value")
    const { writeFile, readFile } = await import("node:fs/promises")
    const flat = (JSON.parse(await readFile(file, "utf8")) as { entries: Array<{ fields: Array<Record<string, string>> }> }).entries.map((entry) => ({
      description: "CNBC password",
      valueCipher: entry.fields[0]!.valueCipher,
      iv: entry.fields[0]!.iv,
      tag: entry.fields[0]!.tag,
    }))
    await writeFile(file, JSON.stringify(flat))
    const migrated = openVault(file, key)
    await migrated.load()
    const fieldId = migrated.list()[0]!.fields[0]!.id
    const reopened = openVault(file, key)
    await reopened.load()
    expect(reopened.list()[0]!.fields[0]!.id).toBe(fieldId)
  })

  it("reads an old flat vault file as one-field logins", async () => {
    const { file, key } = await freshVault()
    const old = openVault(file, key)
    await old.save("CNBC password", "secret-value")
    const { writeFile, readFile } = await import("node:fs/promises")
    const flat = (JSON.parse(await readFile(file, "utf8")) as { entries: Array<{ fields: Array<Record<string, string>> }> }).entries.map((entry) => ({
      description: "CNBC password",
      valueCipher: entry.fields[0]!.valueCipher,
      iv: entry.fields[0]!.iv,
      tag: entry.fields[0]!.tag,
    }))
    await writeFile(file, JSON.stringify(flat))
    const reopened = openVault(file, key)
    await reopened.load()
    expect(reopened.descriptions()).toEqual(["CNBC password"])
    expect(reopened.readValue("CNBC password")).toBe("secret-value")
  })
})

