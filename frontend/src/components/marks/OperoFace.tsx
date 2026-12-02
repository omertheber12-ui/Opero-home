/** Shared Opero mark face geometry — matches `assets/opero-mark.svg`. */
export function OperoFace({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden
    >
      <rect width="100" height="100" rx="46" fill="var(--navy)" />
      <rect
        x="22.8"
        y="17.4"
        width="54.8"
        height="64.6"
        rx="27"
        fill="var(--surface)"
      />
      <circle cx="50" cy="50.5" r="24.6" fill="var(--face)" />
      <circle cx="42" cy="50" r="4.9" fill="var(--mint)" />
      <circle cx="57.6" cy="49.6" r="4.9" fill="var(--mint)" />
    </svg>
  )
}