import { OperoFace } from "./OperoFace"

export function Wordmark({ className }: { className?: string }) {
  return (
    <div
      className={className}
      dir="ltr"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 2,
      }}
    >
      <OperoFace size={28} eyeRadius={1.5} eyeGap={4.8} />
      <span className="type-wordmark" style={{ color: "var(--navy)" }}>
        OPERO
      </span>
    </div>
  )
}