import { describe, expect, it } from "vitest"
import { parseModelJson } from "../house/model.js"

describe("parseModelJson", () => {
  it("reads a JSON object from the model text", () => {
    expect(parseModelJson("{\"text\":\"On it.\"}")).toEqual({ text: "On it." })
  })
})
