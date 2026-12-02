import { describe, expect, it } from "vitest"
import { foldSocketMessages, initialSocketStore, type InboundMessage } from "../socketState.ts"
import { selectChatVM } from "./chat.ts"
import { selectComputerVM } from "./computer.ts"
import { selectHomeVM } from "./home.ts"

const SAMPLE: InboundMessage[] = [
  { type: "ready", ready: true, mode: "live" },
  {
    type: "thread",
    messages: [
      { role: "user", text: "Compare car insurance" },
      { role: "agent", text: "On it." },
    ],
  },
  { type: "thinking", text: "Browsing quotes…" },
  {
    type: "plan",
    mission: {
      end: "Same cover for less than ₪3,420",
      status: "running",
      steps: [
        { text: "Read policy", status: "done" },
        { text: "Compare quotes", status: "running" },
      ],
    },
  },
  { type: "status", status: "running" },
  {
    type: "work_status",
    status: {
      missionId: "m-car",
      lastAction: "Opened insurer portal",
      updatedAt: 1_735_000_000_000,
    },
  },
  { type: "screen", image: "abc123", width: 1280, height: 800 },
  { type: "driver", driver: "agent" },
]

describe("socket → view-model adapters", () => {
  const state = foldSocketMessages(SAMPLE, {
    ...initialSocketStore("Omer"),
    connected: true,
  })

  it("selectHomeVM maps connection, mission, and did-list activity", () => {
    const home = selectHomeVM(state)
    expect(home.userName).toBe("Omer")
    expect(home.connection).toBe("live")
    expect(home.mission?.id).toBe("m-car")
    expect(home.mission?.goal).toBe("Same cover for less than ₪3,420")
    expect(home.today).toHaveLength(1)
    expect(home.today[0]?.text).toBe("Opened insurer portal")
    expect(home.next).toBeUndefined()
    expect(home.pending).toHaveLength(0)
  })

  it("selectChatVM maps thread lines and thinking", () => {
    const chat = selectChatVM(state)
    expect(chat.connection).toBe("live")
    expect(chat.lines).toHaveLength(2)
    expect(chat.thinking).toBe(true)
    expect(chat.showStatusStrip).toBe(true)
    expect(chat.credentialActive).toBe(false)
  })

  it("selectComputerVM maps stream, driver, and credential heuristic", () => {
    const computer = selectComputerVM(state)
    expect(computer.controller).toBe("opero")
    expect(computer.streamState).toBe("live")
    expect(computer.streamSrc).toBe("data:image/jpeg;base64,abc123")
    expect(computer.passwordOnScreen).toBe(false)
    expect(computer.mission.id).toBe("m-car")
  })

  it("active credential_request sets passwordOnScreen", () => {
    const withCredential = foldSocketMessages(
      [
        ...SAMPLE,
        {
          type: "credential_request",
          request: { id: "c1", site: "Bank", domain: "bank.example" },
        },
      ],
      { ...initialSocketStore(), connected: true },
    )
    expect(selectComputerVM(withCredential).passwordOnScreen).toBe(true)
    expect(selectChatVM(withCredential).credentialActive).toBe(true)
  })

  it("question becomes agent_question pending on home and chat", () => {
    const asked = foldSocketMessages(
      [
        { type: "ready", ready: true },
        {
          type: "question",
          question: "Should I switch?",
          reason: "Saves ₪2,020 a year",
        },
      ],
      { ...initialSocketStore(), connected: true },
    )
    const home = selectHomeVM(asked)
    expect(home.pending).toHaveLength(1)
    expect(home.pending[0]?.source).toBe("agent_question")
    expect(selectChatVM(asked).lines.at(-1)?.text).toBe("Should I switch?")
  })
})