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

