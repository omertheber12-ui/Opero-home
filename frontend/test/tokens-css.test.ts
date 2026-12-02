import { readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"

const TOKEN_HEX_SNIPPETS = [
  "#293754",
  "#1A2440",
  "#09C8B8",
  "#5CE1D4",
  "#0B6B63",
  "#E6F7F5",
  "#F5F7FA",
  "#FFFFFF",
  "#D5DBE4",
  "#4A5672",
  "#5E6A82",
  "#B9C3D6",
  "#000000",
  "#0B111D",
  "#121A2A",
  "#1A2233",
  "#AAB4C8",
  "rgba(41,55,84,0.07)",
  "rgba(41,55,84,0.08)",
  "#FFD59A",
] as const

describe("tokens.css colour tokens", () => {
  it("includes every PDF colour token value", async () => {
    const css = await readFile(new URL("../src/styles/tokens.css", import.meta.url), "utf8")
    const normalized = css.replace(/\s/g, "").toLowerCase()
    for (const snippet of TOKEN_HEX_SNIPPETS) {
      const needle = snippet.replace(/\s/g, "").toLowerCase()
      expect(normalized, `missing ${snippet}`).toContain(needle)
    }
  })
})