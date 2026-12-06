import { mkdtemp, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { AgentFrozen, FakeComputer } from "../src/computer/computer.js"

const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "opero-computer-"))
  dirs.push(dir)
  return dir
}

describe("fake computer", () => {
  it("refuses agent work while the user has the screen and keeps the profile", async () => {
    const dir = await tempDir()
    const computer = new FakeComputer(dir)
    computer.setDriver("user")
    await expect(computer.run("Read the heading", {}, () => undefined)).rejects.toBeInstanceOf(AgentFrozen)
    computer.setDriver("agent")
    await computer.close()
    expect((await stat(dir)).isDirectory()).toBe(true)
  })
})
