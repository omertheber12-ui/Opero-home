import { readFile, access } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import { catalog } from "../src/i18n/catalog"
import { outboundContractSamples } from "../src/lib/houseOutbound.ts"

describe("house page", () => {
  it("HTTP transport delivers work_status on every poll", async () => {
    const src = await readFile(new URL("../src/lib/http-connection.mjs", import.meta.url), "utf8")
    expect(src).toContain('type: "work_status"')
    expect(src).not.toContain('waiting ? "answer"')
  })

  it("exposes insurance prompt copy in English and Hebrew", () => {
    expect(catalog.en["prompt.insurance"]).toBeTruthy()
    expect(catalog.he["prompt.insurance"]).toBeTruthy()
  })

  it("lists credential and vault contract sends in the outbound helper", () => {
    const types = new Set(outboundContractSamples.map((message) => message.type))
    for (const type of ["credential_save", "credential_skip", "vault_upsert", "vault_delete", "vault_reveal"]) {
      expect(types.has(type)).toBe(true)
    }
  })

  it("handles credential_request from the house", async () => {
    const src = await readFile(new URL("../src/vm/socketState.ts", import.meta.url), "utf8")
    expect(src).toContain('type: "credential_request"')
  })

  describe("installable app", () => {
    const read = (name: string) => readFile(new URL(`../${name}`, import.meta.url), "utf8")
    const exists = (name: string) => access(new URL(`../${name}`, import.meta.url)).then(() => true, () => false)

    it("has a standalone manifest with icons that exist on disk", async () => {
      const manifest = JSON.parse(await read("manifest.webmanifest"))
      expect(manifest.name).toBe("Opero")
      expect(manifest.short_name).toBe("Opero")
      expect(manifest.display).toBe("standalone")
      expect(manifest.start_url).toBe("./#chat")
      expect(manifest.scope).toBe("./")
      expect(manifest.theme_color).toBe("#FFFFFF")
      expect(manifest.background_color).toBe("#F5F7FA")
      expect(manifest.icons.map((icon: { purpose?: string }) => icon.purpose)).toContain("maskable")
      for (const icon of manifest.icons) expect(await exists(icon.src)).toBe(true)
      expect(await exists("assets/icons/apple-touch-icon.png")).toBe(true)
    })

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
      const shellCss = await readFile(new URL("../src/shell/shell.css", import.meta.url), "utf8")
      expect(shellCss).toMatch(/env\(safe-area-inset-bottom/)
    })

    it("has a service worker that skips the intro video and cross-origin requests", async () => {
      const sw = await read("sw.js")
      expect(sw).not.toContain("mp4")
      expect(sw).toContain("url.origin !== self.location.origin")
      expect(sw).toContain('request.method !== "GET"')
    })

    it("service worker leaves /api alone", async () => {
      const sw = await read("sw.js")
      expect(sw).toMatch(/pathname\.startsWith\("\/api\/"\)/)
      expect(sw.indexOf('startsWith("/api/")')).toBeLessThan(sw.indexOf("respondWith"))
    })

    it("pre-caches the offline shell and manifest", async () => {
      const sw = await read("sw.js")
      expect(sw).toContain('"./index.html"')
      expect(sw).toContain('"./manifest.webmanifest"')
    })

    it("picks the transport where the connection is created", async () => {
      const src = await readFile(new URL("../src/vm/HouseProvider.tsx", import.meta.url), "utf8")
      expect(src).toContain("transportFor(houseUrl)")
      expect(src).toContain("createHttpConnection({")
    })

    it("pre-caches only files that exist", async () => {
      const sw = await read("sw.js")
      const shell = sw.match(/const SHELL = \[([\s\S]*?)\]/)?.[1] ?? ""
      const paths = [...shell.matchAll(/"([^"]+)"/g)].map((m) => m[1])
      expect(paths.length).toBeGreaterThan(5)
      for (const p of paths) expect(await exists(p === "./" ? "index.html" : p)).toBe(true)
    })

    it("keeps phone inputs at 16px with the base rule's specificity", async () => {
      const css = await readFile(new URL("../src/components/Composer.css", import.meta.url), "utf8")
      expect(css).toMatch(/font-size:\s*16px/)
    })

    it("registers the service worker from the React entry", async () => {
      const main = await readFile(new URL("../src/main.tsx", import.meta.url), "utf8")
      expect(main).toContain('register("./sw.js")')
    })
  })
})