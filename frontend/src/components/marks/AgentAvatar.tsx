import { OperoFace } from "./OperoFace"

export type AgentAvatarSize = 76 | 28 | 20

const AVATAR_SPEC: Record<AgentAvatarSize, { face: number; halo: boolean }> = {
  76: { face: 52, halo: true },
  28: { face: 28, halo: false },
  20: { face: 20, halo: false },
}

export function AgentAvatar({
  size,
  className,
}: {
  size: AgentAvatarSize
  className?: string
}) {
  const spec = AVATAR_SPEC[size]
  return (
    <div
      className={className}
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: size === 76 ? "50%" : undefined,
        boxShadow: spec.halo
          ? "0 0 0 8px rgba(9, 200, 184, 0.12), 0 12px 32px rgba(9, 200, 184, 0.25)"
          : undefined,
      }}
    >
      <OperoFace size={spec.face} />
    </div>
  )
}