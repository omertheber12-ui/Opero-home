import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Icon, ICON_NAMES } from "./Icon"

describe("Icon", () => {
  it("renders each icon name without throwing", () => {
    for (const name of ICON_NAMES) {
      const { container } = render(<Icon name={name} />)
      expect(container.querySelector("svg")).toBeTruthy()
    }
    render(<Icon name="home" active />)
  })
})