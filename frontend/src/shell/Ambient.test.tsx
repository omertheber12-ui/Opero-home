import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import Ambient from "./Ambient"

describe("Ambient", () => {
  it("renders three ambient blobs", () => {
    const { container } = render(<Ambient />)
    expect(container.querySelectorAll(".ambient-blob")).toHaveLength(3)
  })
})