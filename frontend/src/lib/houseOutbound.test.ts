import { describe, expect, it } from "vitest"
import contract from "../../socket-contract.json"
import {
  outboundContractSamples,
  remoteInputToHouseMessage,
} from "./houseOutbound.ts"

const pageTypes = new Set(
  (contract.pageToHouse as Array<{ type: string }>).map((row) => row.type),
)

describe("house outbound shapes", () => {
  it("sample sends use contract type names", () => {
    for (const message of outboundContractSamples) {
      expect(pageTypes.has(message.type), message.type).toBe(true)
    }
  })

  it("remote input maps to contract type names", () => {
    const mapped = [
      remoteInputToHouseMessage({ kind: "click", x: 1, y: 2 }),
      remoteInputToHouseMessage({ kind: "scroll", dx: 0, dy: 1 }),
      remoteInputToHouseMessage({ kind: "scroll", dx: 0, dy: -1 }),
      remoteInputToHouseMessage({ kind: "type", text: "x" }),
      remoteInputToHouseMessage({ kind: "press", key: "Tab" }),
    ]
    for (const message of mapped) {
      expect(message).not.toBeNull()
      expect(pageTypes.has(message!.type), message!.type).toBe(true)
    }
  })
})