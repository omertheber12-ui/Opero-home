import { readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import { explainLiteral, explainMessage, flatCalls, loadContract, renderTypeSection, typeSection } from "../contract.mjs"
import { readFrame } from "../read-frame.mjs"
import { outboundContractSamples } from "../src/lib/houseOutbound.ts"

const contract = loadContract()

const OUTBOUND_SOURCES = [
  "../src/vm/HouseProvider.tsx",
  "../src/vm/houseShell.tsx",
  "../src/screens/Chat.tsx",
  "../src/screens/Vault.tsx",
  "../src/screens/Account.tsx",
  "../src/lib/houseOutbound.ts",
] as const

describe("page socket contract", () => {
  it("ignores a bad frame and keeps an unknown type", () => {
    expect(readFrame("{")).toBeNull()
    expect(readFrame("[]")).toBeNull()
    expect(readFrame(JSON.stringify({ type: "not-a-real-type" }))).toEqual({ type: "not-a-real-type" })
  })

  it("sends only contract types with contract shapes", async () => {
    const chunks = await Promise.all(OUTBOUND_SOURCES.map((path) => readFile(new URL(path, import.meta.url), "utf8")))
    const houseProvider = chunks[0]
    expect(houseProvider).toContain('from "../lib/read-frame.mjs"')
    expect(houseProvider).not.toContain("JSON.parse(event.data)")

    for (const sample of outboundContractSamples) {
      expect(explainMessage(contract.pageToHouse, sample), JSON.stringify(sample)).toBeNull()
    }

    const calls = chunks.flatMap((src) => flatCalls(src))
    expect(calls.length).toBeGreaterThan(0)
    for (const call of calls) {
      expect(explainLiteral(contract.pageToHouse, call), JSON.stringify(call)).toBeNull()
    }
    for (const alias of contract.houseInboundAliases) {
      expect(calls.some((call) => call.type === alias)).toBe(false)
    }
  })

  it("rejects a field whose shape changed", () => {
    expect(explainMessage(contract.pageToHouse, { type: "mission", text: 1 })).toBe("mission.text should be string")
  })

  it("keeps the generated type tables equal to the JSON", async () => {
    const markdown = await readFile(new URL("../CONTRACT.md", import.meta.url), "utf8")
    expect(typeSection(markdown)).toBe(renderTypeSection(contract))
  })
})