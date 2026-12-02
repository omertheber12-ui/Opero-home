import { useEffect } from "react"
import {
  computerFixtureVariants,
  type ComputerFixtureVariant,
} from "../vm/fixtures.ts"
import { setComputerOverlayOpen } from "../shell/computerOverlay"

const VARIANTS = Object.keys(computerFixtureVariants) as ComputerFixtureVariant[]

function setVariant(name: ComputerFixtureVariant) {
  const url = new URL(window.location.href)
  url.searchParams.set("computerVariant", name)
  window.location.href = url.toString()
}

export default function ComputerDemo() {
  const active = new URLSearchParams(window.location.search).get("computerVariant")

  useEffect(() => {
    setComputerOverlayOpen(true)
    return () => setComputerOverlayOpen(false)
  }, [])

  return (
    <div
      className="lg"
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 8,
        padding: 12,
        position: "relative",
        zIndex: 130,
      }}
    >
      {VARIANTS.map((name) => (
        <button
          key={name}
          type="button"
          onClick={() => setVariant(name)}
          style={{
            minHeight: 36,
            padding: "6px 12px",
            borderRadius: "var(--radius-pill)",
            border: "1px solid var(--border-strong)",
            background: active === name ? "var(--tint-navy-8)" : "transparent",
            cursor: "pointer",
            font: "inherit",
            fontSize: 13,
          }}
        >
          {name}
        </button>
      ))}
    </div>
  )
}