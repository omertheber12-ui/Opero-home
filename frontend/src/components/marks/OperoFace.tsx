/** Shared Opero mark face geometry scaled to `size` px. */
export function OperoFace({
  size,
  eyeRadius,
  eyeGap,
}: {
  size: number
  eyeRadius: number
  eyeGap: number
}) {
  const rOuter = (8 / 28) * size
  const inset = (5 / 28) * size
  const window = (18 / 28) * size
  const rWindow = (5 / 28) * size
  const rFace = (6.5 / 28) * size
  const center = size / 2
  const eyeY = (13.4 / 28) * size
  const leftEyeX = center - eyeGap / 2
  const rightEyeX = center + eyeGap / 2

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      aria-hidden
    >
      <rect width={size} height={size} rx={rOuter} fill="var(--navy)" />
      <rect
        x={inset}
        y={inset}
        width={window}
        height={window}
        rx={rWindow}
        fill="var(--surface)"
      />
      <circle cx={center} cy={center} r={rFace} fill="var(--face)" />
      <circle cx={leftEyeX} cy={eyeY} r={eyeRadius} fill="var(--mint)" />
      <circle cx={rightEyeX} cy={eyeY} r={eyeRadius} fill="var(--mint)" />
    </svg>
  )
}