import { describe, expect, it } from "vitest"
import { catalog } from "./catalog"

describe("catalog locale parity", () => {
  it("every en key exists in he and vice versa", () => {
    const enKeys = Object.keys(catalog.en).sort()
    const heKeys = Object.keys(catalog.he).sort()
    expect(heKeys).toEqual(enKeys)
    for (const key of enKeys) {
      expect(catalog.he[key as keyof typeof catalog.he], `missing he for ${key}`).toBeTruthy()
      expect(catalog.en[key as keyof typeof catalog.en], `missing en for ${key}`).toBeTruthy()
    }
  })
})