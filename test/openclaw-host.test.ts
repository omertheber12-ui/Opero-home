import { describe, expect, it } from "vitest"
import { createOpenClawHost } from "../house/openclaw-host.js"

describe("openclaw-host", () => {
  it("starts disconnected", () => {
    const host = createOpenClawHost({
      spawnGateway: async () => ({ stop: async () => {} }),
      connectGateway: async () => {
        throw new Error("no connect in this test")
      },
    })
    expect(host.ready()).toBe(false)
  })
})