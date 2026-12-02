import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import Dock from "./Dock"

function wrap(ui: React.ReactElement) {
  return render(<I18nProvider>{ui}</I18nProvider>)
}

describe("Dock", () => {
  afterEach(() => {
    cleanup()
  })
  it("renders five slots in LTR DOM order: home, computer, chat, vault, profile", () => {
    const { container } = wrap(
      <Dock active="home" pending={false} onNavigate={vi.fn()} />,
    )
    const slots = Array.from(
      container.querySelectorAll<HTMLElement>("[data-dock-slot]"),
    ).map((el) => el.dataset.dockSlot)
    expect(slots).toEqual(["home", "computer", "chat", "vault", "profile"])
  })

  it("uses tab-bar id and dock aria label from catalog", () => {
    wrap(<Dock active="chat" pending={false} onNavigate={vi.fn()} />)
    const bar = screen.getByRole("navigation", { name: catalog.en["a11y.dock"] })
    expect(bar).toHaveAttribute("id", "tab-bar")
  })

  it("sets orb pending aria-label from catalog when pending", () => {
    wrap(<Dock active="home" pending onNavigate={vi.fn()} />)
    const orb = screen.getByRole("button", { name: catalog.en["a11y.orbPending"] })
    expect(orb).toBeInTheDocument()
    expect(orb).toHaveAttribute("data-dock-slot", "chat")
  })

  it("sets orb default aria-label when not pending", () => {
    wrap(<Dock active="home" pending={false} onNavigate={vi.fn()} />)
    expect(
      screen.getByRole("button", { name: catalog.en["a11y.orb"] }),
    ).toBeInTheDocument()
  })

  it("is not rendered when hidden", () => {
    wrap(<Dock active="home" pending={false} hidden onNavigate={vi.fn()} />)
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument()
  })
})