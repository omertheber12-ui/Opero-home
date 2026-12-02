import { readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import { CLOUD_HOUSE_URL, HOUSE_WS_URL, houseUrlFor, needsHouse, resolveHouse, transportFor } from "../config.mjs"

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
  it("has no code field, no stored code and no Authorization header", async () => {
    const html = await readFile(new URL("../legacy/index.html", import.meta.url), "utf8")
    for (const gone of ["access-input", "access-connect", "accessWrong", "getCode", "4401", "authorization", "Bearer", "opero-access"]) {
      expect(html).not.toContain(gone)
    }
    expect(html).not.toMatch(/<input[^>]*(access|code)/i)
    expect(html).not.toMatch(/localStorage\.setItem\([^)]*accessCode/)
    // Old devices drop the code they stored before.
    expect(html).toMatch(/localStorage\.removeItem\("opero\.accessCode"\)/)
  })
  it("the connection modules never send a code", async () => {
    for (const name of ["connection.mjs", "http-connection.mjs"]) {
      const src = await readFile(new URL(`../${name}`, import.meta.url), "utf8")
      expect(src).not.toMatch(/opero-access|Bearer|getCode|4401/)
      expect(src).not.toMatch(/authorization\s*[:=\]]/i)
    }
  })
  it("keeps the no-house notice with the demo link in both languages", async () => {
    const html = await readFile(new URL("../legacy/index.html", import.meta.url), "utf8")
    expect(html).toContain('href="?demo=insurance#insurance"')
    const { labels } = await import("../legacy/labels.js")
    for (const t of [labels.en, labels.he]) {
      for (const k of ["noHouseTitle", "noHouseBody", "noHouseDemo"]) expect(t[k]).toBeTruthy()
      for (const k of Object.keys(t)) expect(k.startsWith("access")).toBe(false)
    }
  })
})
