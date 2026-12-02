import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import Intro from "./Intro"

function mockMatchMedia(matches = false) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

describe("Intro", () => {
  beforeEach(() => {
    mockMatchMedia(true)
    window.location.hash = "#intro"
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("shows enter immediately when reduced motion is on", () => {
    render(
      <I18nProvider>
        <Intro />
      </I18nProvider>,
    )
    expect(screen.getByTestId("intro-screen")).toBeInTheDocument()
    expect(screen.getByTestId("intro-enter")).toHaveTextContent(
      catalog.en["intro.enter"],
    )
  })
})