import { type ChatFixtureVariant, chatFixtureVariants } from "../vm/fixtures.ts"
import Chat from "../screens/Chat"

const VARIANTS = Object.keys(chatFixtureVariants) as ChatFixtureVariant[]

function setVariant(name: ChatFixtureVariant) {
  const url = new URL(window.location.href)
  url.searchParams.set("chatVariant", name)
  window.location.href = url.toString()
}

export default function ChatDemo() {
  const active = new URLSearchParams(window.location.search).get("chatVariant")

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
      <Chat />
    </div>
  )
}