import { homeFixtureVariants, type HomeFixtureVariant } from "../vm/fixtures.ts"
import Home from "../screens/Home"

const VARIANTS = Object.keys(homeFixtureVariants) as HomeFixtureVariant[]

function setVariant(name: HomeFixtureVariant) {
  const url = new URL(window.location.href)
  url.searchParams.set("homeVariant", name)
  window.location.href = url.toString()
}

export default function HomeDemo() {
  const active = new URLSearchParams(window.location.search).get("homeVariant")

  return (
    <div>
      <div
        className="lg"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          padding: 12,
          marginBottom: 8,
          borderRadius: "var(--radius-card)",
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
      <Home />
    </div>
  )
}