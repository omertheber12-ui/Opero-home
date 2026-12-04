import { describe, expect, it } from "vitest"
import { mapClick } from "../actions.js"
import { working } from "../fixtures.js"
import type { ClientFrame } from "../../shared/types.js"

describe("mapClick", () => {
  it("maps dock and watch to local routes with no frame (joint certificate page-local)", () => {
    expect(mapClick("dock-home", working, "chat")).toEqual({ route: "home" })
    expect(mapClick("dock-opero", working, "home")).toEqual({ route: "chat" })
    expect(mapClick("dock-computer", working, "home")).toEqual({ route: "computer" })
    expect(mapClick("dock-vault", working, "home")).toEqual({ route: "vault" })
    expect(mapClick("dock-account", working, "home")).toEqual({ route: "account" })
    expect(mapClick("now-watch", working, "home")).toEqual({ route: "computer" })
    expect(mapClick("status-strip", working, "chat")).toEqual({ route: "computer" })
    expect(mapClick("computer-close", working, "computer")).toEqual({ route: "chat" })
  })

  it("routes watch controls to the computer", () => {
    expect(mapClick("now-watch", working, "home")).toEqual({ route: "computer" })
    expect(mapClick("now-watch", working, "chat")).toEqual({ route: "computer" })
    expect(mapClick("status-strip", working, "chat")).toEqual({ route: "computer" })
  })

  it("maps only joint-certificate ClientFrame variants: mission steer answer driver", () => {
    expect(mapClick("prompt-insurance", working, "chat")).toEqual({
      frame: { type: "mission", text: "Check my insurance" } satisfies ClientFrame,
    })
    expect(mapClick("needs-approve", working, "chat")).toEqual({
      frame: { type: "answer", action: "approve" },
    })
    expect(mapClick("needs-not-now", working, "home")).toEqual({
      frame: { type: "answer", action: "not-now" },
      dismissNeedsOnHome: true,
    })
    expect(mapClick("needs-review", working, "home")).toEqual({
      route: "chat",
      frame: { type: "answer", action: "review" },
    })
    expect(mapClick("skip-c", working, "computer")).toEqual({
      frame: { type: "steer", text: "Skip Insurer C" },
    })
    expect(mapClick("also-home", working, "computer")).toEqual({
      frame: { type: "steer", text: "Also check home insurance" },
    })
    expect(mapClick("take-over", working, "computer")).toEqual({
      frame: { type: "driver", who: "user" },
    })
    expect(mapClick("give-back", working, "computer")).toEqual({
      frame: { type: "driver", who: "agent" },
    })
  })

  it("never returns a frame for vault or account dock", () => {
    expect(mapClick("dock-vault", working, "home").frame).toBeUndefined()
    expect(mapClick("dock-account", working, "home").frame).toBeUndefined()
  })

  it("maps plan open close and prompt today locally with no new frames", () => {
    expect(mapClick("plan-open", working, "computer")).toEqual({ planOpen: true })
    expect(mapClick("plan-close", working, "computer")).toEqual({ planOpen: false })
    expect(mapClick("prompt-today", working, "chat")).toEqual({ route: "home", openToday: true })
    expect(mapClick("prompt-ok", working, "chat")).toEqual({ route: "home" })
  })
})