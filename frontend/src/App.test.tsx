import { render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import App from "./App"
import { catalog } from "./i18n/catalog"

describe("App", () => {
  beforeEach(() => {
    window.location.hash = "#home"
  })

  it("renders home on the home route", () => {
    render(<App />)
    expect(screen.getByTestId("home-screen")).toBeInTheDocument()
    expect(screen.getByText(catalog.en["status.live"])).toBeInTheDocument()
  })
})