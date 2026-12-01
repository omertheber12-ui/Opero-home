import { readFile, access } from "node:fs/promises"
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
    const exists = (name: string) => access(new URL(`../${name}`, import.meta.url)).then(() => true, () => false)

    it("has a standalone manifest with icons that exist on disk", async () => {
      const manifest = JSON.parse(await read("manifest.webmanifest"))
      expect(manifest.name).toBe("Opero")
      expect(manifest.short_name).toBe("Opero")
      expect(manifest.display).toBe("standalone")
      expect(manifest.start_url).toBe("./#home")
      expect(manifest.scope).toBe("./")
      expect(manifest.theme_color).toBe("#F5F7FA")
      expect(manifest.background_color).toBe("#F5F7FA")
      expect(manifest.orientation).toBe("portrait")
      expect(manifest.icons.map((icon: { purpose?: string }) => icon.purpose)).toContain("maskable")
      for (const icon of manifest.icons) expect(await exists(icon.src)).toBe(true)
      expect(await exists("assets/icons/apple-touch-icon.png")).toBe(true)
      for (const icon of [
        "assets/icons/icon-1024.png",
        "assets/icons/favicon-32.png",
        "assets/icons/icon.svg",
        "assets/icons/icon-maskable.svg",
      ]) {
        expect(await exists(icon)).toBe(true)
      }
    })

    it("declares the manifest, apple tags and safe-area viewport in the head", async () => {
      const html = await read("index.html")
      expect(html).toContain("viewport-fit=cover")
      expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest"')
      expect(html).toContain('rel="apple-touch-icon" href="./assets/icons/apple-touch-icon.png"')
      expect(html).toContain('rel="icon" href="./assets/icons/favicon-32.png" type="image/png" sizes="32x32"')
      expect(html).toContain('name="apple-mobile-web-app-capable" content="yes"')
      expect(html).toContain('name="mobile-web-app-capable" content="yes"')
      expect(html).toContain('name="apple-mobile-web-app-title" content="Opero"')
      expect(html).toContain('name="apple-mobile-web-app-status-bar-style"')
      expect(html).toContain('name="theme-color" content="#F5F7FA"')
      expect(html).toContain("env(safe-area-inset-bottom)")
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

    it("pre-caches the HTTP transport so the offline shell can load", async () => {
      const sw = await read("sw.js")
      expect(sw).toContain('"./http-connection.mjs"')
      expect(sw).toContain('"./connection.mjs"')
    })

    it("picks the transport where the connection is created", async () => {
      const html = await read("index.html")
      expect(html).toContain("transportFor(houseWs)")
      expect(html).toContain("createHttpConnection({")
    })

    it("pre-caches only files that exist", async () => {
      const sw = await read("sw.js")
      const shell = sw.match(/const SHELL = \[([\s\S]*?)\]/)?.[1] ?? ""
      const paths = [...shell.matchAll(/"([^"]+)"/g)].map((m) => m[1])
      expect(paths.length).toBeGreaterThan(5)
      for (const p of paths) expect(await exists(p === "./" ? "index.html" : p)).toBe(true)
    })

    it("keeps phone inputs at 16px with the base rule's specificity", async () => {
      const html = await read("index.html")
      const baseInputs = html.match(
        /select,\s*input:not\(\[type\]\)[\s\S]*?textarea\s*\{([\s\S]*?)\}/,
      )?.[1]
      expect(baseInputs).toMatch(/font-size:\s*16px/)
    })

    it("uses design tokens and phone-first workspace layout in the stylesheet", async () => {
      const html = await read("index.html")
      const root = html.match(/:root\s*\{([\s\S]*?)\n\s*\}/)?.[1] ?? ""
      expect(root).toMatch(/--mint:\s*#09c8b8/i)
      expect(root).toMatch(/--stage:\s*#0b111d/i)
      expect(root).toMatch(/--danger:\s*#b3261e/i)
      expect(root).toMatch(/--good-text:\s*#0b6b63/i)
      expect(html).toMatch(/\.workspace\s*\{[^}]*display:\s*block/)
      expect(html).toMatch(/\.agent-nav\s*\{[^}]*display:\s*none/)
      expect(html).not.toMatch(/@media \(max-width: 1180px\)/)
      expect(html).toContain("id=\"tab-bar\"")
      expect(html).toContain("class=\"app app-shell\"")
    })
  })

  describe("phone routing", () => {
    const read = () => readFile(new URL("../index.html", import.meta.url), "utf8")

    it("pushes the found-chat agent screen on insurance and house routes", async () => {
      const html = await read()
      expect(html).toContain('id="tab-found"')
      expect(html).toContain('id="panel-found"')
      expect(html).toContain('id="agent-back"')
      expect(html).toContain('id="agent-monitor"')
      expect(html).toMatch(/data-l="tabFound"/)
      expect(html).toMatch(/id="tab-chat"/)
      expect(html).toContain("opero.agentSegment")
      expect(html).toContain("sessionStorage.setItem")
      expect(html).toMatch(/function selectAgentSegment/)
      expect(html).not.toMatch(/id="tab-activity"/)
      expect(html).toMatch(/id="dock"[^>]*\bhidden\b/)
      expect(html).toMatch(/function syncAgentScreen[\s\S]*panel\.hidden = false/)
    })

    it("routes home, vault, account, and agent hashes to their views", async () => {
      const html = await read()
      expect(html).toContain('hash === "#account"')
      expect(html).toContain('id="view-account"')
      expect(html).toContain('$("#view-account").hidden = view !== "account"')
    })

    it("wires the tab bar for Home, Vault, and Account", async () => {
      const html = await read()
      const bar = html.match(/<nav class="tab-bar"[\s\S]*?<\/nav>/)?.[0] ?? ""
      expect(bar).toContain('id="tab-bar"')
      expect(bar).toContain('href="#home"')
      expect(bar).toContain('href="#vault"')
      expect(bar).toContain('href="#account"')
      expect(bar).toMatch(/data-l="tabHome"/)
      expect(bar).toMatch(/data-l="tabVault"/)
      expect(bar).toMatch(/data-l="tabAccount"/)
    })

    it("hides the tab bar on intro, agent views, and full-screen computer", async () => {
      const html = await read()
      expect(html).toContain("function updateTabBar")
      expect(html).toMatch(/function updateTabBar[\s\S]*view === "home"/)
      expect(html).toMatch(/function updateTabBar[\s\S]*full\.hidden/)
      expect(html).toContain("updateTabBar()")
    })

    it("wires the phone vault tab layout", async () => {
      const html = await read()
      expect(html).toContain('id="view-vault"')
      expect(html).toContain('class="trust-item"')
      expect(html).toContain('id="vault-search"')
      expect(html).toContain('id="vault-entries"')
      expect(html).toContain('id="vault-add"')
      expect(html).toMatch(/topbar\.dataset\.shell = "vault"/)
      expect(html).toMatch(/\.vault-inner[\s\S]*calc\(100px \+ env\(safe-area-inset-bottom\)\)/)
      expect(html).toMatch(/\.search-pill \.search-icon/)
      expect(html).toMatch(/\.entry-fields/)
      expect(html).toMatch(/\.entry-identity/)
    })

    it("wires the phone full-screen computer layout", async () => {
      const html = await read()
      expect(html).toContain('id="full-close"')
      expect(html).toContain('id="full-now-text"')
      expect(html).toContain('data-l="fullPinchHint"')
      expect(html).toContain('data-l="fullTrust"')
      expect(html).toContain('id="full-steps"')
      expect(html).toMatch(/background:\s*var\(--stage\)/)
      expect(html).toContain('$("#full-now-text").textContent')
    })

    it("wires the phone home banner, agents list, and product switcher sheet", async () => {
      const html = await read()
      expect(html).toContain('id="home-ok-banner"')
      expect(html).toContain('id="home-product-open"')
      expect(html).toContain('id="product-sheet"')
      expect(html).toContain('class="sheet-scrim"')
      expect(html).toContain('id="insurance-card"')
      expect(html).toContain('function setProductSheet')
      expect(html).toMatch(/topbar\.dataset\.shell = "home"/)
      expect(html).toMatch(/\.topbar\[data-shell="home"\][\s\S]*#vault-open/)
      expect(html).toMatch(/\.topbar\[data-shell="home"\][\s\S]*#lang-toggle/)
      expect(html).not.toContain(".popover")
    })
  })

  describe("design handoff", () => {
    const repo = (name: string) =>
      access(new URL(`../../design/${name}`, import.meta.url)).then(() => true, () => false)

    it("has the phone design assets on disk for implementers", async () => {
      expect(await repo("docs/PHONE-APP.md")).toBe(true)
      expect(await repo("docs/opero-design-rules.md")).toBe(true)
      expect(await repo("screens/91-phone-launch.png")).toBe(true)
      expect(await repo("design-source/PhoneHome.dc.html")).toBe(true)
    })
  })
})
