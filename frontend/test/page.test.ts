import { readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"

describe("house page", () => {
  it("sends every chat line as mission and polls work status", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8")
    expect(html).toContain('send({ type: "mission", text })')
    expect(html).not.toContain('waiting ? "answer"')
    expect(html).toContain('send({ type: "work_status" })')
  })

  it("has every label in English and Hebrew", async () => {
    const { labels } = await import("../labels.js")
    expect(Object.keys(labels.he).sort()).toEqual(Object.keys(labels.en).sort())
  })

  it("asks the house agent for a read-only insurance check", async () => {
    const { labels } = await import("../labels.js")
    for (const text of [labels.en, labels.he]) {
      expect(text.insuranceMission).toContain("https://harb.cma.gov.il")
    }
    expect(labels.en.insuranceMission).toContain("Do not change, cancel or buy anything.")
  })

  it("sends the sign-in card and vault messages that the contract defines", async () => {
    const html = await readFile(new URL("../index.html", import.meta.url), "utf8")
    for (const type of ["credential_save", "credential_skip", "vault_upsert", "vault_delete", "vault_reveal"]) {
      expect(html).toContain(`type: "${type}"`)
    }
    expect(html).toContain('message.type === "credential_request"')
  })
  describe("installable app", () => {
    const read = (name: string) => readFile(new URL(`../${name}`, import.meta.url), "utf8")

    it("declares the manifest, apple tags and safe-area viewport in the head", async () => {
      const html = await read("index.html")
      expect(html).toContain("viewport-fit=cover")
      expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest"')
      expect(html).toContain('rel="apple-touch-icon" href="./assets/icons/apple-touch-icon.png"')
      expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"')
      expect(html).toContain('name="mobile-web-app-capable" content="yes"')
      expect(html).toContain('name="apple-mobile-web-app-title" content="Opero"')
      expect(html).toContain('name="apple-mobile-web-app-status-bar-style"')
      expect(html).toContain('name="theme-color"')
      expect(html).toContain("env(safe-area-inset-bottom)")
    })

  })
})
