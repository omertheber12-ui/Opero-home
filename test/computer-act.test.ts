import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { StagehandComputer, type StagehandComputerOptions } from "../src/computer.js"

type Launch = NonNullable<StagehandComputerOptions["launch"]>
type CreateStagehand = NonNullable<StagehandComputerOptions["createStagehand"]>

async function wokenComputer() {
  const gotos: string[] = []
  const acts: string[] = []
  const page = {
    url: async () => "about:blank",
    title: async () => "",
    screenshot: async () => new Uint8Array(),
    evaluate: async () => undefined,
    setViewportSize: async () => undefined,
    type: async () => undefined,
    keyPress: async () => undefined,
    click: async () => undefined,
    scroll: async () => undefined,
    goto: async (url: string) => {
      gotos.push(url)
      return null
    },
  }
  const browser = {
    sessionId: "s1",
    connected: true,
    closed: false,
    context: { activePage: async () => page, pages: async () => [page], newPage: async () => page },
    close: async () => undefined,
    disconnect: async () => undefined,
  }
  const launch = (async () => browser) as unknown as Launch
  const createStagehand: CreateStagehand = async () => ({
    act: async (instruction) => {
      acts.push(instruction)
      return { data: { success: true, message: "" } }
    },
    extract: async () => ({ data: {} }),
    observe: async () => ({ data: [] }),
    close: async () => undefined,
  })
  const computer = new StagehandComputer({
    dataDir: await mkdtemp(join(tmpdir(), "opero-act-")),
    apiKey: "bb-test",
    api: {
      createContext: async () => ({ id: "ctx" }),
      createSession: async () => ({ id: "s1", connectUrl: "" }),
      retrieve: async () => ({ id: "s1", status: "RUNNING", connectUrl: "" }),
      liveView: async () => "",
      release: async () => undefined,
    },
    launch,
    createStagehand,
  })
  await computer.wake()
  return { computer, gotos, acts }
}

describe("StagehandComputer.act", () => {
  it("navigates a Go to instruction with the page, not Stagehand act", async () => {
    const { computer, gotos, acts } = await wokenComputer()
    await computer.act("Go to https://example.com")
    expect(gotos).toEqual(["https://example.com"])
    expect(acts).toEqual([])
  })

  it("passes other instructions to Stagehand act", async () => {
    const { computer, gotos, acts } = await wokenComputer()
    await computer.act("Click the More information link")
    expect(acts).toEqual(["Click the More information link"])
    expect(gotos).toEqual([])
  })
})
