import { readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import { CLOUD_HOUSE_URL, HOUSE_WS_URL, houseUrlFor, needsHouse, resolveHouse, transportFor } from "../config.mjs"
import { catalog } from "../src/i18n/catalog"

describe("houseUrlFor", () => {
  it("uses the local house on localhost", () => {
    expect(houseUrlFor({ hostname: "localhost" }, "wss://x.example")).toBe(HOUSE_WS_URL)
    expect(houseUrlFor({ hostname: "127.0.0.1" }, "wss://x.example")).toBe(HOUSE_WS_URL)
    expect(houseUrlFor({ hostname: "::1" })).toBe(HOUSE_WS_URL)
    expect(houseUrlFor({ hostname: "[::1]" })).toBe(HOUSE_WS_URL)
  })
  it("uses the cloud house elsewhere", () => {
    expect(houseUrlFor({ hostname: "opero.vercel.app" }, "wss://house.up.railway.app")).toBe("wss://house.up.railway.app")
    expect(houseUrlFor({ hostname: "opero.vercel.app" }, "")).toBe("")
    expect(houseUrlFor({ hostname: "opero.vercel.app" })).toBe(CLOUD_HOUSE_URL)
    expect(CLOUD_HOUSE_URL).toBe("/api")
  })
  it("decides when the not-connected card shows", () => {
    expect(needsHouse(false, "")).toBe(true)
    expect(needsHouse(true, "")).toBe(false)
    expect(needsHouse(false, "wss://h")).toBe(false)
  })
})

describe("transportFor", () => {
  it("picks http for /api and https, ws for ws://", () => {
    expect(transportFor("/api")).toBe("http")
    expect(transportFor("https://x.test/api")).toBe("http")
    expect(transportFor("ws://127.0.0.1:8787")).toBe("ws")
    expect(transportFor("wss://x.test")).toBe("ws")
  })
})

describe("resolveHouse", () => {
  it("honours ?house= only on localhost", () => {
    expect(resolveHouse({ hostname: "localhost" }, new URLSearchParams("house=ws://127.0.0.1:9"))).toBe("ws://127.0.0.1:9")
    expect(resolveHouse({ hostname: "localhost" }, new URLSearchParams(""))).toBe(HOUSE_WS_URL)
    expect(resolveHouse({ hostname: "opero.vercel.app" }, new URLSearchParams("house=wss://evil.example"), "wss://real.example")).toBe("wss://real.example")
  })
})

describe("no access code in the page", () => {
  const PAGE_GLOBS = [
    "../index.html",
    "../src/main.tsx",
    "../src/vm/HouseProvider.tsx",
    "../src/screens/Chat.tsx",
    "../src/screens/Account.tsx",
    "../src/screens/Vault.tsx",
  ] as const

  it("has no code field, no stored code and no Authorization header", async () => {
    const chunks = await Promise.all(PAGE_GLOBS.map((path) => readFile(new URL(path, import.meta.url), "utf8")))
    const page = chunks.join("\n")
    for (const gone of ["access-input", "access-connect", "accessWrong", "getCode", "4401", "authorization", "Bearer", "opero-access"]) {
      expect(page).not.toContain(gone)
    }
    expect(page).not.toMatch(/<input[^>]*(access|code)/i)
    expect(page).not.toMatch(/localStorage\.setItem\([^)]*accessCode/)
  })
  it("the connection modules never send a code", async () => {
    for (const name of ["connection.mjs", "http-connection.mjs", "src/lib/connection.mjs", "src/lib/http-connection.mjs"]) {
      const src = await readFile(new URL(`../${name}`, import.meta.url), "utf8")
      expect(src).not.toMatch(/opero-access|Bearer|getCode|4401/)
      expect(src).not.toMatch(/authorization\s*[:=\]]/i)
    }
  })
  it("keeps locale strings free of access-prefixed keys", () => {
    for (const t of [catalog.en, catalog.he]) {
      for (const k of Object.keys(t)) expect(k.startsWith("access")).toBe(false)
    }
  })
})