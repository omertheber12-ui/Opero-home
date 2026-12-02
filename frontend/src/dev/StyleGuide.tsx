import { useState, type CSSProperties } from "react"
import { Icon, ICON_NAMES } from "../components/Icon"
import { AgentAvatar } from "../components/marks/AgentAvatar"
import { OperoOrb } from "../components/marks/OperoOrb"
import { Wordmark } from "../components/marks/Wordmark"
import { useReducedMotion } from "../hooks/useReducedMotion"
import { type CatalogKey } from "../i18n/catalog"
import { useI18n } from "../i18n/I18nProvider"

const COLOR_TOKENS = [
  "--navy",
  "--navy-hover",
  "--mint",
  "--mint-light",
  "--good-text",
  "--good-tint",
  "--bg",
  "--surface",
  "--border-strong",
  "--text-2",
  "--text-3",
  "--on-navy-2",
  "--face",
  "--stage",
  "--stage-2",
  "--stage-chrome",
  "--stage-text-2",
  "--tint-navy-7",
  "--tint-navy-8",
  "--amber-text",
] as const

const GLASS_VARIANTS = ["lg", "lgd", "lgx", "lgn", "lgnx"] as const

const SAMPLE_KEYS: CatalogKey[] = [
  "home.headline.clear",
  "home.headline.one",
  "chat.ask",
  "status.live",
  "status.offline",
  "composer.mission",
]

const guideStyles = `
.style-guide--motion-off .orb-dot,
.style-guide--motion-off .pulse-dot {
  animation: none !important;
}
`

export default function StyleGuide() {
  const { locale, setLocale, t } = useI18n()
  const systemReduced = useReducedMotion()
  const [previewReduced, setPreviewReduced] = useState(false)
  const [stageChromeVisible, setStageChromeVisible] = useState(true)
  const motionOff = systemReduced || previewReduced

  return (
    <>
      <style>{guideStyles}</style>
      <div
        className={motionOff ? "style-guide style-guide--motion-off" : "style-guide"}
        style={{
          padding: "calc(env(safe-area-inset-top) + 16px) var(--gutter) 48px",
          maxWidth: 420,
          margin: "0 auto",
        }}
      >
        <header style={{ marginBottom: 24 }}>
          <Wordmark />
          <h1 className="type-title-s" style={{ margin: "12px 0 8px" }}>
            Design tokens
          </h1>
          <p className="type-small" style={{ color: "var(--text-3)", margin: 0 }}>
            PDF §1 · §11 · §10 — dev route{" "}
            <code>#dev/tokens</code>
          </p>
        </header>

        <section style={{ marginBottom: 28 }}>
          <h2 className="type-eyebrow">Locale</h2>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button
              type="button"
              onClick={() => setLocale("en")}
              style={toggleStyle(locale === "en")}
              aria-pressed={locale === "en"}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLocale("he")}
              style={toggleStyle(locale === "he")}
              aria-pressed={locale === "he"}
            >
              עברית
            </button>
          </div>
          <ul className="type-body" style={{ marginTop: 12, paddingInlineStart: 20 }}>
            {SAMPLE_KEYS.map((key) => (
              <li key={key} style={{ marginBottom: 6 }}>
                <span className="type-label" style={{ color: "var(--text-3)" }}>
                  {key}
                </span>
                <br />
                {t(key, key === "home.headline.many" ? { n: 3 } : undefined)}
              </li>
            ))}
          </ul>
        </section>

        <section style={{ marginBottom: 28 }}>
          <h2 className="type-eyebrow">Colour tokens</h2>
          <p className="type-small" style={{ color: "var(--text-3)", margin: "4px 0 12px" }}>
            Prefer Latin numerals inside <code>&lt;bdi&gt;</code> in production UI.
          </p>
          <h3 className="type-label" style={{ marginBottom: 8 }}>
            Light tokens
          </h3>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))",
              gap: 10,
            }}
          >
            {COLOR_TOKENS.map((token) => (
              <Swatch key={token} name={token} />
            ))}
          </div>
          <h3 className="type-label" style={{ margin: "20px 0 8px", color: "var(--stage-text-2)" }}>
            Stage &amp; overlays
          </h3>
          <button
            type="button"
            onClick={() => setStageChromeVisible((v) => !v)}
            style={{
              ...toggleStyle(stageChromeVisible),
              marginBottom: 10,
              fontSize: 13,
            }}
          >
            {stageChromeVisible ? "Hide" : "Show"} stage context
          </button>
          {stageChromeVisible ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))",
                gap: 10,
                padding: 12,
                borderRadius: "var(--radius-tile)",
                background: "var(--stage)",
                color: "#fff",
              }}
            >
              {COLOR_TOKENS.slice(13, 20).map((token) => (
                <Swatch key={`stage-${token}`} name={token} onDark />
              ))}
            </div>
          ) : null}
        </section>

        <section style={{ marginBottom: 28 }}>
          <h2 className="type-eyebrow">Glass</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {GLASS_VARIANTS.map((variant) => (
              <div
                key={variant}
                className={variant}
                style={{
                  borderRadius: "var(--radius-card-s)",
                  padding: "14px 16px",
                  minHeight: 52,
                }}
              >
                <span className="type-label">.{variant}</span>
              </div>
            ))}
          </div>
        </section>

        <section style={{ marginBottom: 28 }}>
          <h2 className="type-eyebrow">Icons</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(72px, 1fr))",
              gap: 12,
              color: "var(--navy)",
            }}
          >
            {ICON_NAMES.map((name) => (
              <div
                key={name}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 6,
                  padding: 8,
                  borderRadius: "var(--radius-tile)",
                  background: "var(--surface)",
                  border: "1px solid var(--border-strong)",
                }}
              >
                <Icon name={name} active={name === "home"} />
                <span className="type-label" style={{ fontSize: 10, textAlign: "center" }}>
                  {name}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section style={{ marginBottom: 28 }}>
          <h2 className="type-eyebrow">Marks</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
            <Wordmark />
            <OperoOrb />
            <OperoOrb pending />
            <AgentAvatar size={76} />
            <AgentAvatar size={28} />
            <AgentAvatar size={20} />
          </div>
        </section>

        <section style={{ marginBottom: 28 }}>
          <h2 className="type-eyebrow">Reduced motion</h2>
          <p className="type-small" style={{ margin: "4px 0 12px", color: "var(--text-2)" }}>
            System:{" "}
            <strong>{systemReduced ? "reduce" : "no preference"}</strong>
            . PDF §1 disables pulse, orb-dot, needs-glow, cursor-drift, wave-bar, sheet, and
            chevron transitions.
          </p>
          <label className="type-body" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type="checkbox"
              checked={previewReduced}
              onChange={(e) => setPreviewReduced(e.target.checked)}
            />
            Preview reduced motion on this page
          </label>
          <div style={{ marginTop: 16, display: "flex", alignItems: "center", gap: 12 }}>
            <span
              className="orb-dot"
              style={{
                width: 15,
                height: 15,
                borderRadius: "50%",
                background: "var(--mint)",
                display: "inline-block",
              }}
            />
            <span className="type-small">orb-dot pulse</span>
          </div>
        </section>
      </div>
    </>
  )
}

function Swatch({ name, onDark }: { name: string; onDark?: boolean }) {
  return (
    <div>
      <div
        style={{
          height: 44,
          borderRadius: "var(--radius-tile)",
          background: `var(${name})`,
          border: onDark ? "1px solid var(--stage-chrome)" : "1px solid var(--border-strong)",
        }}
      />
      <span
        className="type-label"
        style={{
          display: "block",
          marginTop: 4,
          fontSize: 10,
          color: onDark ? "var(--stage-text-2)" : "var(--text-3)",
          wordBreak: "break-all",
        }}
      >
        {name}
      </span>
    </div>
  )
}

function toggleStyle(active: boolean): CSSProperties {
  return {
    padding: "8px 14px",
    borderRadius: "var(--radius-pill)",
    border: `1px solid ${active ? "var(--navy)" : "var(--border-strong)"}`,
    background: active ? "var(--tint-navy-8)" : "var(--surface)",
    color: "var(--navy)",
    font: "inherit",
    fontWeight: 600,
    cursor: "pointer",
  }
}