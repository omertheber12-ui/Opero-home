import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import AppShell from "../shell/AppShell"
import { setComputerOverlayOpen } from "../shell/computerOverlay"
import {
  computerFixture,
  computerFixtureVariants,
} from "../vm/fixtures.ts"
import type { ComputerVM } from "../vm/types.ts"
import { COMPUTER_WAKE_MS } from "./computerMachine"

const useComputerVM = vi.fn((): ComputerVM => computerFixtureVariants.watch)

vi.mock("../vm/useComputerVM.ts", () => ({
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

function renderComputer(vm: ComputerVM = computerFixtureVariants.watch) {
  useComputerVM.mockReturnValue(vm)
  setComputerOverlayOpen(true)
  return render(
    <I18nProvider>
      <AppShell>
        <main>underlay</main>
      </AppShell>
    </I18nProvider>,
  )
}

describe("Computer overlay §4.4 / §9.2", () => {
  beforeEach(() => {
    mockMatchMedia(false)
    vi.useFakeTimers()
    setComputerOverlayOpen(false)
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setComputerOverlayOpen(false)
  })

  it("exposes full dialog and live screen image", () => {
    renderComputer()
  const dialog = document.getElementById("full")
    expect(dialog).toBeInTheDocument()
    expect(dialog).toHaveAttribute("role", "dialog")
    expect(document.getElementById("screen")).toBeInTheDocument()
  })

  it("collapses island and idle chrome after 3s on open", () => {
    renderComputer()
    const island = screen.getByTestId("computer-island")
    expect(island).toHaveAttribute("aria-expanded", "true")
    act(() => {
      vi.advanceTimersByTime(COMPUTER_WAKE_MS)
    })
    expect(island).toHaveAttribute("aria-expanded", "false")
    expect(screen.getByRole("dialog").querySelector(".computer__chrome--idle")).toBeTruthy()
  })

  it("tap screen wakes chrome without expanding island", () => {
    renderComputer()
    act(() => {
      vi.advanceTimersByTime(COMPUTER_WAKE_MS)
    })
    const hit = screen.getByRole("button", { name: catalog.en["a11y.computer"] })
    fireEvent.click(hit)
    expect(screen.getByTestId("computer-island")).toHaveAttribute("aria-expanded", "false")
    expect(screen.getByRole("dialog").querySelector(".computer__chrome--idle")).toBeFalsy()
  })

  it("hides stream and disables take over in signin", () => {
    renderComputer(computerFixtureVariants.signin)
    expect(document.getElementById("screen")).toHaveAttribute("hidden")
    expect(screen.getByTestId("computer-signin")).toBeInTheDocument()
    expect(screen.getByTestId("computer-take-over")).toHaveAttribute("hidden")
  })

  it("exposes #take Pause agent and #hand Resume agent", () => {
    renderComputer()
    const take = document.querySelector("#take")
    const hand = document.querySelector("#hand")
    expect(take?.textContent).toMatch(/Pause agent/)
    expect(hand?.textContent).toMatch(/Resume agent/)
    expect(take).not.toHaveAttribute("hidden")
    expect(hand).toHaveAttribute("hidden")
    expect(document.querySelector("#driver-hint")?.textContent).toMatch(/Opero is driving/)
  })

  it("shows #hand and driving hint when user controls", () => {
    renderComputer(computerFixtureVariants.control)
    expect(document.querySelector("#take")).toHaveAttribute("hidden")
    expect(document.querySelector("#hand")).not.toHaveAttribute("hidden")
    expect(document.querySelector("#driver-hint")?.textContent).toMatch(/You are driving/)
  })

  it("password wins over idle fade", () => {
    renderComputer(computerFixtureVariants.signin)
    act(() => {
      vi.advanceTimersByTime(COMPUTER_WAKE_MS)
    })
    expect(screen.getByRole("dialog").querySelector(".computer__chrome--idle")).toBeFalsy()
  })

  it("shows connecting pill when stream is not live", () => {
    renderComputer(computerFixture)
    expect(screen.getByTestId("computer-stream-status")).toHaveTextContent(
      catalog.en["computer.connecting"],
    )
  })

  it("shows empty mission calm state", () => {
    renderComputer(computerFixtureVariants.empty)
    expect(screen.getByText(catalog.en["computer.nothingRunning"])).toBeInTheDocument()
    expect(document.getElementById("screen")).toHaveAttribute("hidden")
  })

  it("confirms give back when closing in control mode", () => {
    renderComputer(computerFixtureVariants.control)
    fireEvent.click(screen.getByRole("button", { name: catalog.en["a11y.close"] }))
    expect(screen.getByText(catalog.en["computer.closeConfirm"])).toBeInTheDocument()
  })
})