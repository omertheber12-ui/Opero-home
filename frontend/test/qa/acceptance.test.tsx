import { readFile } from "node:fs/promises"
import path from "node:path"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import Composer from "../../src/components/Composer"
import Dock from "../../src/components/Dock"
import { I18nProvider } from "../../src/i18n/I18nProvider"
import { catalog } from "../../src/i18n/catalog"
import Chat from "../../src/screens/Chat"
import Home from "../../src/screens/Home"
import UserBubble from "../../src/screens/UserBubble"
import Ambient from "../../src/shell/Ambient"
import AppShell from "../../src/shell/AppShell"
import { setComputerOverlayOpen } from "../../src/shell/computerOverlay"
import {
  chatFixture,
  chatFixtureVariants,
  computerFixtureVariants,
  homeFixture,
  homeFixtureVariants,
} from "../../src/vm/fixtures.ts"
import type { ChatVM, ComputerVM, HomeVM } from "../../src/vm/types.ts"
import {
  initialPendingState,
  orbPending,
  reducePending,
  showNeedsCard,
} from "../../src/vm/pendingMachine.ts"
import { COMPUTER_WAKE_MS } from "../../src/screens/computerMachine"

const useHomeVM = vi.fn((): HomeVM => homeFixture)
const useChatVM = vi.fn((): ChatVM => chatFixture)
const useComputerVM = vi.fn((): ComputerVM => computerFixtureVariants.watch)

vi.mock("../../src/vm/useHomeVM.ts", () => ({
  useHomeVM: () => useHomeVM(),
}))

vi.mock("../../src/vm/useChatVM.ts", () => ({
  useChatVM: () => useChatVM(),
}))

vi.mock("../../src/vm/useComputerVM.ts", () => ({
  useComputerVM: () => useComputerVM(),
}))

function mockMatchMedia(matches = false) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

function wrap(ui: React.ReactElement) {
  return render(<I18nProvider>{ui}</I18nProvider>)
}

const frontendRoot = path.join(process.cwd())

function readSrc(file: string) {
  return readFile(path.join(frontendRoot, file), "utf8")
}

describe("PDF §6 / §14 / §16 QA acceptance", () => {
  beforeEach(() => {
    mockMatchMedia(false)
    useHomeVM.mockReturnValue(homeFixture)
    useChatVM.mockReturnValue(chatFixture)
    useComputerVM.mockReturnValue(computerFixtureVariants.watch)
    setComputerOverlayOpen(false)
    window.location.hash = ""
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    setComputerOverlayOpen(false)
    window.location.hash = ""
    sessionStorage.clear()
  })

  it("§6.1 dock LTR order: Home, Computer, Orb, Vault, Profile", () => {
    const { container } = wrap(
      <Dock active="home" pending={false} onNavigate={vi.fn()} />,
    )
    const slots = Array.from(
      container.querySelectorAll<HTMLElement>("[data-dock-slot]"),
    ).map((el) => el.dataset.dockSlot)
    expect(slots).toEqual(["home", "computer", "chat", "vault", "profile"])
  })

  it("§6.2 pending: needs card on home, orb glow off home (pendingMachine + Home)", () => {
    const items = homeFixture.pending
    const shown = reducePending(initialPendingState(), { type: "sync", items })
    expect(showNeedsCard(shown.phase, true)).toBe(true)
    expect(orbPending(shown.phase, true)).toBe(false)
    expect(orbPending(shown.phase, false)).toBe(true)

    useHomeVM.mockReturnValue(homeFixture)
    window.location.hash = "#home"
    wrap(
      <AppShell>
        <Home />
      </AppShell>,
    )
    expect(screen.getByTestId("needs-card")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: catalog.en["a11y.orb"] }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("button", { name: catalog.en["a11y.orbPending"] }),
    ).not.toBeInTheDocument()
  })

  it("§6.3 solid navy on now-card and user bubbles only (not glass .lg)", async () => {
    const nowCss = await readSrc("src/screens/NowCard.css")
    const bubbleCss = await readSrc("src/screens/UserBubble.css")
    expect(nowCss).toMatch(/\.now-card\s*\{[^}]*background:\s*var\(--navy\)/s)
    expect(bubbleCss).toMatch(
      /\.user-bubble\s*\{[^}]*background:\s*var\(--navy\)/s,
    )

    useHomeVM.mockReturnValue(homeFixture)
    window.location.hash = "#home"
    wrap(
      <AppShell>
        <Home />
      </AppShell>,
    )
    const now = screen.getByTestId("now-card")
    expect(now.classList.contains("now-card")).toBe(true)
    expect(now.classList.contains("lg")).toBe(false)

    cleanup()
    wrap(<UserBubble text="Hello" />)
    const bubble = screen.getByTestId("user-bubble")
    expect(bubble.classList.contains("user-bubble")).toBe(true)
    expect(bubble.classList.contains("lg")).toBe(false)
  })

  it("§6.4 ambient layer has three blobs", () => {
    const { container } = wrap(<Ambient />)
    expect(container.querySelectorAll(".ambient-blob")).toHaveLength(3)
  })

  it("§6.5 composer swaps mic for send when text is entered", () => {
    wrap(<Composer tone="light" placeholder="Type" onSend={vi.fn()} />)
    expect(
      screen.getByRole("button", { name: catalog.en["a11y.record"] }),
    ).toBeInTheDocument()
    expect(document.querySelector("#send")).toHaveClass("sr-only")
    fireEvent.change(screen.getByPlaceholderText("Type"), {
      target: { value: "ship it" },
    })
    expect(document.querySelector("#send")).toHaveClass("composer-action--round")
    expect(
      screen.getByRole("button", { name: catalog.en["a11y.send"] }),
    ).toBeInTheDocument()
  })

  it("§6.6 empty chat shows ready prompts", () => {
    useChatVM.mockReturnValue(chatFixture)
    window.location.hash = "#chat"
    wrap(
      <AppShell>
        <Chat />
      </AppShell>,
    )
    expect(screen.getByTestId("chat-empty")).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: catalog.en["prompt.insurance"] }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: catalog.en["prompt.review"] }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: catalog.en["prompt.today"] }),
    ).toBeInTheDocument()
  })

  it("§6.7 status strip only when a mission is running", () => {
    useChatVM.mockReturnValue(chatFixtureVariants.thread)
    window.location.hash = "#chat"
    wrap(
      <AppShell>
        <Chat />
      </AppShell>,
    )
    expect(screen.getByTestId("status-strip")).toBeInTheDocument()

    cleanup()
    useChatVM.mockReturnValue(chatFixtureVariants.noMission)
    wrap(
      <AppShell>
        <Chat />
      </AppShell>,
    )
    expect(screen.queryByTestId("status-strip")).not.toBeInTheDocument()
  })

  it("§6.8 computer password hides stream and shows signing veil", () => {
    vi.useFakeTimers()
    useComputerVM.mockReturnValue(computerFixtureVariants.signin)
    setComputerOverlayOpen(true)
    wrap(
      <AppShell>
        <main>underlay</main>
      </AppShell>,
    )
    expect(document.getElementById("screen")).toHaveAttribute("hidden")
    expect(screen.getByTestId("computer-signin")).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(COMPUTER_WAKE_MS)
    })
    expect(
      screen.getByRole("dialog").querySelector(".computer__chrome--idle"),
    ).toBeFalsy()
  })

  it("§6.9 reduced motion stylesheet is bundled and disables animations", async () => {
    const main = await readSrc("src/main.tsx")
    expect(main).toContain('"./styles/motion.css"')

    const motion = await readSrc("src/styles/motion.css")
    expect(motion).toMatch(/prefers-reduced-motion:\s*reduce/)
    const reducedTail = motion.split(/prefers-reduced-motion:\s*reduce/)[1] ?? ""
    expect(reducedTail).toMatch(/animation:\s*none/)
    expect(reducedTail).toContain(".pulse-dot")
  })

  it("§6.10 offline home greys live pill to Offline", () => {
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
    useHomeVM.mockReturnValue(homeFixtureVariants.offline)
    window.location.hash = "#home"
    const { container } = wrap(
      <AppShell>
        <Home />
      </AppShell>,
    )
    expect(screen.queryByText(catalog.en["status.live"])).not.toBeInTheDocument()
    const pill = container.querySelector(".home__status")
    expect(pill).toHaveClass("home__status--offline")
    expect(pill?.classList.contains("lg")).toBe(true)
    expect(within(pill as HTMLElement).getByText(catalog.en["status.offline"])).toBeInTheDocument()
    expect(within(pill as HTMLElement).queryByText(catalog.en["status.live"])).toBeNull()
    expect(document.querySelector("#conn-text")?.textContent).toBe("Offline")
  })
})