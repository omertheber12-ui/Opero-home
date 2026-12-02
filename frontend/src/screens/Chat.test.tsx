import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import AppShell from "../shell/AppShell"
import {
  chatFixture,
  chatFixtureVariants,
  homeFixture,
} from "../vm/fixtures.ts"
import type { ChatVM } from "../vm/types.ts"
import { ACTIVITY_OPEN_KEY } from "./activityOpen"
import Chat from "./Chat"

const useChatVM = vi.fn((): ChatVM => chatFixture)
const useHomeVM = vi.fn(() => homeFixture)

vi.mock("../vm/useChatVM.ts", () => ({
  useChatVM: () => useChatVM(),
}))

vi.mock("../vm/useHomeVM.ts", () => ({
  useHomeVM: () => useHomeVM(),
}))

function mockMatchMedia(matches = false) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

function renderChat(vm: ChatVM = chatFixture) {
  useChatVM.mockReturnValue(vm)
  useHomeVM.mockReturnValue(homeFixture)
  window.location.hash = "#chat"
  return render(
    <I18nProvider>
      <AppShell>
        <Chat />
      </AppShell>
    </I18nProvider>,
  )
}

describe("Chat §4.2 empty prompts", () => {
  beforeEach(() => {
    mockMatchMedia(false)
    vi.stubGlobal(
      "Date",
      class extends Date {
        constructor(...args: unknown[]) {
          if (args.length === 0) {
            super("2026-12-02T18:00:00+02:00")
            return
          }
          super(...(args as ConstructorParameters<typeof Date>))
        }
      },
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    window.location.hash = ""
    sessionStorage.clear()
  })

  it("shows hero prompts and live header on empty chat", () => {
    renderChat()
    expect(screen.getByTestId("chat-empty")).toBeInTheDocument()
    expect(screen.getByText(catalog.en["chat.ask"])).toBeInTheDocument()
    expect(screen.getByText(catalog.en["status.live"])).toBeInTheDocument()
    expect(screen.getByRole("button", { name: catalog.en["prompt.insurance"] })).toBeInTheDocument()
  })

  it("exposes #ready-badge Ready and Mission heading", () => {
    renderChat()
    expect(document.querySelector("#ready-badge")?.textContent).toBe("Ready")
    expect(screen.getByRole("heading", { name: "Mission", level: 2 })).toBeInTheDocument()
    expect(document.querySelector("#conn-text")?.textContent).toBe("Live")
  })

  it("sends canned insurance mission from the insurance prompt", () => {
    renderChat()
    fireEvent.click(screen.getByRole("button", { name: catalog.en["prompt.insurance"] }))
    expect(screen.queryByTestId("chat-empty")).not.toBeInTheDocument()
    expect(screen.getByTestId("chat-thread")).toBeInTheDocument()
    expect(screen.getByText(catalog.en["prompt.insurance"])).toBeInTheDocument()
    expect(screen.getByPlaceholderText(catalog.en["composer.reply"])).toBeInTheDocument()
  })

  it("navigates home from review prompt", () => {
    renderChat()
    fireEvent.click(screen.getByRole("button", { name: catalog.en["prompt.review"] }))
    expect(window.location.hash).toBe("#home")
  })

  it("opens home activity from today prompt", () => {
    renderChat()
    fireEvent.click(screen.getByRole("button", { name: catalog.en["prompt.today"] }))
    expect(window.location.hash).toBe("#home")
    expect(sessionStorage.getItem(ACTIVITY_OPEN_KEY)).toBe("1")
  })

  it("shows pending count badge on review prompt", () => {
    renderChat()
    const review = screen.getByRole("button", { name: catalog.en["prompt.review"] })
    expect(within(review).getByText(String(homeFixture.pending.length))).toBeInTheDocument()
  })
})

describe("Chat §4.3 thread", () => {
  beforeEach(() => {
    mockMatchMedia(false)
    vi.useFakeTimers()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    window.location.hash = ""
    sessionStorage.clear()
  })

  it("renders mission status strip only when mission is running", () => {
    renderChat(chatFixtureVariants.thread)
    expect(screen.getByTestId("status-strip")).toBeInTheDocument()
    cleanup()
    renderChat(chatFixtureVariants.noMission)
    expect(screen.queryByTestId("status-strip")).not.toBeInTheDocument()
  })

  it("clears pending after approve", async () => {
    renderChat(chatFixtureVariants.thread)
    const card = screen.getByTestId("approval-card")
    fireEvent.click(within(card).getByRole("button", { name: catalog.en["approval.approve"] }))
    expect(screen.getByTestId("approval-saving")).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500)
    })
    expect(screen.queryByTestId("approval-card")).not.toBeInTheDocument()
    expect(screen.queryByTestId("approval-approved")).not.toBeInTheDocument()
  })

  it("uses column-reverse thread with bubbles", () => {
    renderChat(chatFixtureVariants.thread)
    const thread = screen.getByTestId("chat-thread")
    expect(thread).toHaveClass("chat__thread")
    expect(thread.id).toBe("thread")
    expect(screen.getAllByTestId("user-bubble").length).toBeGreaterThan(0)
    expect(screen.getAllByTestId("agent-message").length).toBeGreaterThan(0)
  })
})