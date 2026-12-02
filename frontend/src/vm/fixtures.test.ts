import { describe, expect, it } from "vitest"
import {
  HOME_FIXTURE_JSON,
  homeFixture,
  homeFixtureVariants,
} from "./fixtures.ts"
import type { HomeVM } from "./types.ts"

function assertHomeVm(vm: HomeVM) {
  expect(typeof vm.userName).toBe("string")
  expect(vm.connection === "live" || vm.connection === "offline").toBe(true)
  expect(Array.isArray(vm.pending)).toBe(true)
  expect(Array.isArray(vm.today)).toBe(true)
  for (const item of vm.pending) {
    expect(item.id.length).toBeGreaterThan(0)
    expect(["agent_question", "insurance_ok", "house_ok"]).toContain(item.source)
  }
}

describe("fixtures §12", () => {
  it("exports PDF home fixture JSON with Omer", () => {
    expect(HOME_FIXTURE_JSON.home.userName).toBe("Omer")
    expect(homeFixture).toEqual(HOME_FIXTURE_JSON.home)
  })

  it("default fixture matches PDF fields", () => {
    assertHomeVm(homeFixture)
    expect(homeFixture.pending).toHaveLength(1)
    expect(homeFixture.pending[0]?.id).toBe("p1")
    expect(homeFixture.mission?.id).toBe("m1")
    expect(homeFixture.next?.title).toBe("Electricity bill check")
  })

  it("provides all §12 variants", () => {
    const keys = [
      "noPending",
      "threePending",
      "noMission",
      "offline",
      "emptyToday",
      "longTitle",
      "hebrew",
    ] as const
    for (const key of keys) {
      assertHomeVm(homeFixtureVariants[key])
    }
    expect(homeFixtureVariants.noPending.pending).toHaveLength(0)
    expect(homeFixtureVariants.threePending.pending).toHaveLength(3)
    expect(homeFixtureVariants.noMission.mission).toBeUndefined()
    expect(homeFixtureVariants.offline.connection).toBe("offline")
    expect(homeFixtureVariants.emptyToday.today).toHaveLength(0)
    expect(homeFixtureVariants.longTitle.pending[0]?.title).toHaveLength(80)
    expect(homeFixtureVariants.hebrew.userName).toMatch(/[\u0590-\u05FF]/)
  })
})