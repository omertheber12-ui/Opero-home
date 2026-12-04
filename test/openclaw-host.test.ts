import { describe, expect, it } from "vitest"
import { createOpenClawHost, toolCrumbFromGatewayPayload } from "../house/openclaw-host.js"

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

  it("maps gateway tool events to activity crumbs", () => {
    expect(
      toolCrumbFromGatewayPayload("session.tool", {
        data: { name: "read", phase: "start" },
      }),
    ).toBe("read: start")
    expect(toolCrumbFromGatewayPayload("chat", { text: "hello" })).toBeNull()
  })
})