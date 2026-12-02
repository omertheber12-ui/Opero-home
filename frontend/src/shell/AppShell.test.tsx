import { render, screen, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import { setComputerOverlayOpen } from "./computerOverlay"
import AppShell from "./AppShell"

describe("AppShell dock visibility", () => {
  beforeEach(() => {
    setComputerOverlayOpen(false)
    window.location.hash = "#home"
  })

  afterEach(() => {
    cleanup()
    setComputerOverlayOpen(false)
    window.location.hash = ""
  })

  it("shows dock on home", () => {
    render(
      <I18nProvider>
        <AppShell>
          <main>child</main>
        </AppShell>
      </I18nProvider>,
    )
    expect(
      screen.getByRole("navigation", { name: catalog.en["a11y.dock"] }),
    ).toBeInTheDocument()
  })

  it("hides dock on intro route", () => {
    window.location.hash = "#intro"
    render(
      <I18nProvider>
        <AppShell>
          <main>child</main>
        </AppShell>
      </I18nProvider>,
    )
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument()
  })

  it("hides dock when computer overlay is open", () => {
    setComputerOverlayOpen(true)
    render(
      <I18nProvider>
        <AppShell>
          <main>child</main>
        </AppShell>
      </I18nProvider>,
    )
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument()
  })
})