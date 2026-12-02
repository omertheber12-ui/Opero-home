import { OperoFace } from "./OperoFace"

export function Wordmark({ className }: { className?: string }) {
  return (
    <h1
      className={["wordmark", className].filter(Boolean).join(" ")}
      dir="ltr"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 2,
        margin: 0,
      }}
    >
      <OperoFace size={28} />
      <span id="title" className="sr-only">
        Opero
      </span>
      <span
        className="pero type-wordmark"
        style={{ color: "var(--navy)" }}
        aria-hidden="true"
      >
        PERO
      </span>
    </h1>
  )
}
