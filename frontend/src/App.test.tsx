import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import App from "./App"
import { catalog } from "./i18n/catalog"

describe("App", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    window.location.hash = "#home"
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("renders home on the home route", () => {
    render(<App />)
    expect(screen.getByTestId("home-screen")).toBeInTheDocument()
    expect(screen.getByText(catalog.en["status.live"])).toBeInTheDocument()
  })
})