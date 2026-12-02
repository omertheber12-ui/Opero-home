import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import { SocketStoreProvider } from "../vm/socketStore.tsx"
import Account from "./Account"

vi.mock("../vm/useFixtures.ts", () => ({
  fixturesEnabled: () => true,
  useFixtures: () => true,
}))

vi.mock("../vm/HouseProvider.tsx", () => ({
  useHouseSend: () => null,
}))

describe("Account", () => {
  beforeEach(() => {
    window.location.hash = "#account"
  })

  afterEach(() => {
    cleanup()
    window.location.hash = ""
  })

  it("links to vault and switches language in the UI", () => {
    render(
      <I18nProvider>
        <SocketStoreProvider>
          <Account />
        </SocketStoreProvider>
      </I18nProvider>,
    )
    expect(screen.getByTestId("account-screen")).toBeInTheDocument()
    const vaultLink = screen.getByRole("link", { name: catalog.en["account.vaultLink"] })
    expect(vaultLink).toHaveAttribute("href", "#vault")

    fireEvent.change(screen.getByRole("combobox", { name: catalog.en["account.language"] }), {
      target: { value: "he" },
    })
    expect(document.documentElement.lang).toBe("he")
    expect(document.documentElement.dir).toBe("rtl")
  })
})