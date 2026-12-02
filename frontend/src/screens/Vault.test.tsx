import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { I18nProvider } from "../i18n/I18nProvider"
import { catalog } from "../i18n/catalog"
import { SocketStoreProvider } from "../vm/socketStore.tsx"
import Vault from "./Vault"

vi.mock("../vm/useFixtures.ts", () => ({
  fixturesEnabled: () => true,
  useFixtures: () => true,
}))

vi.mock("../vm/HouseProvider.tsx", () => ({
  useHouseSend: () => null,
}))

describe("Vault", () => {
  beforeEach(() => {
    window.location.hash = "#vault"
  })

  afterEach(() => {
    cleanup()
    window.location.hash = ""
  })

  it("renders empty vault state", () => {
    render(
      <I18nProvider>
        <SocketStoreProvider>
          <Vault />
        </SocketStoreProvider>
      </I18nProvider>,
    )
    expect(screen.getByTestId("vault-screen")).toBeInTheDocument()
    expect(screen.getByText(catalog.en["vault.empty"])).toBeInTheDocument()
  })
})