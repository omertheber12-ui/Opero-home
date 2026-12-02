import { readFile } from "node:fs/promises"
import { describe, expect, it } from "vitest"

const MOTION_CLASSES = [
  "pulse-dot",
  "orb-dot",
  "needs-glow",
  "cursor-drift",
  "wave-bar",
  "sheet",
  "chevron",
] as const

describe("motion.css reduced motion", () => {
  it("disables animation classes when prefers-reduced-motion is reduce", async () => {
    const css = await readFile(new URL("../src/styles/motion.css", import.meta.url), "utf8")
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/)
    const reducedTail = css.split(/prefers-reduced-motion:\s*reduce/)[1] ?? ""
    expect(reducedTail).toMatch(/animation:\s*none/)
    for (const name of MOTION_CLASSES) {
      expect(reducedTail, `missing .${name} in reduced-motion block`).toContain(`.${name}`)
    }
  })
})