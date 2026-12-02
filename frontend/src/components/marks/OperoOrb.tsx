import { OperoFace } from "./OperoFace"

export function OperoOrb({ className, pending }: { className?: string; pending?: boolean }) {
  return (
    <div
      className={className}
      style={{
        position: "relative",
        width: 66,
        height: 66,
        borderRadius: "50%",
        background: "var(--navy)",
        border: "3px solid #fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow:
          "0 0 0 5px rgba(9, 200, 184, 0.10), 0 8px 22px rgba(9, 200, 184, 0.30)",
      }}
    >
      <OperoFace size={34} eyeRadius={1.82} eyeGap={5.83} />
      {pending ? (
        <span
          className="orb-dot"
          aria-hidden
          style={{
            position: "absolute",
            top: -1,
            insetInlineEnd: -1,
            width: 15,
            height: 15,
            borderRadius: "50%",
            background: "var(--mint)",
            border: "2.5px solid #fff",
          }}
        />
      ) : null}
    </div>
  )
}