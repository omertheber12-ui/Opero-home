import { OperoFace } from "./OperoFace"
import "./OperoOrb.css"

export function OperoOrb({
  className,
  pending,
}: {
  className?: string
  pending?: boolean
}) {
  return (
    <div className={className ? `opero-orb ${className}` : "opero-orb"}>
      <OperoFace size={34} />
      {pending ? <span className="orb-dot opero-orb-dot" aria-hidden /> : null}
    </div>
  )
}