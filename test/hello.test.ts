import { describe, expect, it } from "vitest"
import { blankMission } from "../src/domain/mission.js"
import { helloEvents } from "../src/house/hello.js"

const base = {
  level: 2 as const,
  language: "he" as const,
  workStatusPollMs: 1000,
  ready: true,
  mode: "live",
  vaultItems: [],
  messages: [{ role: "user" as const, text: "hi" }],
  mission: null,
  lastMission: null,
  pendingCredential: null,
}

describe("helloEvents", () => {
  it("sends settings, ready, vault, thread when there is no mission", () => {
    const events = helloEvents(base)
    expect(events.map((e) => e.type)).toEqual(["settings", "ready", "vault", "thread"])
    expect(events[0]).toEqual({ type: "settings", level: 2, language: "he", workStatusPollMs: 1000 })
    expect(events[1]).toEqual({ type: "ready", ready: true, mode: "live" })
    expect(events[2]).toEqual({ type: "vault", items: [] })
    expect(events[3]).toEqual({ type: "thread", messages: [{ role: "user", text: "hi" }] })
  })

  it("sends the live mission as the plan, before the last mission", () => {
    const live = blankMission("m-live", "Live", 2)
    const last = blankMission("m-last", "Last", 2)
    const events = helloEvents({ ...base, mission: live, lastMission: last })
    expect(events.map((e) => e.type)).toEqual(["settings", "ready", "vault", "thread", "plan"])
    expect(events[4]).toEqual({ type: "plan", mission: live })
  })

  it("falls back to the last mission, then a pending credential request", () => {
    const last = blankMission("m-last", "Last", 2)
    const request = { id: "c1", reason: "sign in", fields: [] } as never
    const events = helloEvents({ ...base, lastMission: last, pendingCredential: request })
    expect(events.map((e) => e.type)).toEqual(["settings", "ready", "vault", "thread", "plan", "credential_request"])
    expect(events[4]).toEqual({ type: "plan", mission: last })
    expect(events[5]).toEqual({ type: "credential_request", request })
  })

  it("keeps only role and text in the thread", () => {
    const events = helloEvents({
      ...base,
      messages: [{ id: "msg1", role: "agent", text: "ok", at: 1, missionId: null }],
    })
    expect(events[3]).toEqual({ type: "thread", messages: [{ role: "agent", text: "ok" }] })
  })
})
