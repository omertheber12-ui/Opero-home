import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import AppShell from "../shell/AppShell"
import { homeFixture, homeFixtureVariants } from "../vm/fixtures.ts"
import type { HomeVM } from "../vm/types.ts"
import Home from "./Home"

const useHomeVM = vi.fn((): HomeVM => homeFixture)

vi.mock("../vm/useHomeVM.ts", () => ({
  useHomeVM: () => useHomeVM(),
}))

function renderHome(vm: HomeVM = homeFixture) {
  useHomeVM.mockReturnValue(vm)
  window.location.hash = "#home"
  return render(
    <I18nProvider>
      <AppShell>
        <Home />
      </AppShell>
    </I18nProvider>,
  )
}

describe("Home screen §4.1", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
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
    window.location.hash = ""
    sessionStorage.clear()
  })

  it("shows clear headline when nothing is pending", () => {
    renderHome(homeFixtureVariants.noPending)
    expect(screen.getByText(catalog.en["home.headline.clear"])).toBeInTheDocument()
    expect(screen.queryByText(catalog.en["needs.review"])).not.toBeInTheDocument()
  })

  it("shows one pending headline and the needs card", () => {
    renderHome(homeFixture)
    expect(screen.getByText(catalog.en["home.headline.one"])).toBeInTheDocument()
    const card = screen.getByTestId("needs-card")
    expect(within(card).getByText(homeFixture.pending[0]!.title)).toBeInTheDocument()
    expect(within(card).getByRole("button", { name: catalog.en["needs.review"] })).toBeInTheDocument()
  })

  it("renders the now mission card with watch", () => {
    renderHome(homeFixture)
    const now = screen.getByTestId("now-card")
    expect(within(now).getByText(homeFixture.mission!.title)).toBeInTheDocument()
    expect(
      within(now).getAllByRole("button", { name: catalog.en["now.watch"] }),
    ).toHaveLength(2)
  })

  it("hides the needs card after Not now", () => {
    renderHome(homeFixture)
    expect(screen.getByTestId("needs-card")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: catalog.en["common.notNow"] }))
    expect(screen.queryByTestId("needs-card")).not.toBeInTheDocument()
    expect(screen.getByText(catalog.en["home.headline.one"])).toBeInTheDocument()
  })

  it("shows offline status on the live pill", () => {
    renderHome(homeFixtureVariants.offline)
    expect(document.querySelector("#conn-text")?.textContent).toBe("Offline")
    expect(
      screen.getByTestId("home-screen").querySelector(".home__status"),
    ).toHaveTextContent(catalog.en["status.offline"])
  })

  it("exposes #conn-text Live when connection is live", () => {
    renderHome(homeFixture)
    expect(document.querySelector("#conn-text")?.textContent).toBe("Live")
  })

  it("exposes an Opero level-1 heading", () => {
    renderHome(homeFixture)
    expect(screen.getByRole("heading", { name: "Opero", level: 1 })).toBeInTheDocument()
    expect(document.querySelector("#title")?.textContent).toBe("Opero")
  })

  it("uses amber waiting eyebrow when mission is waiting", () => {
    const waiting: HomeVM = {
      ...homeFixture,
      mission: homeFixture.mission
        ? { ...homeFixture.mission, status: "waiting" }
        : undefined,
    }
    renderHome(waiting)
    const eyebrow = screen.getByTestId("now-eyebrow")
    expect(eyebrow).toHaveTextContent(catalog.en["now.waiting"])
    expect(eyebrow.className).toMatch(/waiting/)
  })
})