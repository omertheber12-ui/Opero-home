import type { ReactNode, SVGProps } from "react"

export const ICON_NAMES = [
  "home",
  "computer",
  "vault",
  "profile",
  "plus",
  "mic",
  "send",
  "close",
  "chevron-down",
  "chevron-up",
  "chevron-end",
  "check",
  "list-check",
  "calendar",
  "shield",
  "check-circle",
  "clock",
  "hand",
  "keyboard",
  "lock",
  "document",
  "expand",
  "agent-cursor",
] as const

export type IconName = (typeof ICON_NAMES)[number]

const STROKE = 1.8

type StrokeCap = SVGProps<SVGPathElement>["strokeLinecap"]
type StrokeJoin = SVGProps<SVGPathElement>["strokeLinejoin"]

function stroke(
  width = STROKE,
): Pick<SVGProps<SVGPathElement>, "stroke" | "strokeWidth" | "strokeLinecap" | "strokeLinejoin"> {
  return {
    stroke: "currentColor",
    strokeWidth: width,
    strokeLinecap: "round" as StrokeCap,
    strokeLinejoin: "round" as StrokeJoin,
  }
}

export interface IconProps {
  name: IconName
  active?: boolean
  size?: number
  className?: string
  "aria-hidden"?: boolean
  title?: string
}

export function Icon({ name, active = false, size = 24, className, title }: IconProps) {
  const s = stroke()
  const rectStroke = {
    ...s,
    fill: "none" as const,
  }

  let body: ReactNode
  switch (name) {
    case "home":
      body = (
        <path
          d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19z"
          fill={active ? "currentColor" : "none"}
          {...s}
        />
      )
      break
    case "computer":
      body = (
        <>
          <rect x="3" y="4" width="18" height="12.5" rx="2.5" {...rectStroke} />
          <path d="M8.5 20.5h7M12 16.5v4" {...s} />
        </>
      )
      break
    case "vault":
      body = (
        <>
          <rect x="3.5" y="4" width="17" height="15" rx="3" {...rectStroke} />
          <circle cx="12" cy="11.5" r="3.2" {...rectStroke} />
          <path d="M12 8.3V7M12 16v-1.3M7 19v1.5M17 19v1.5" {...s} />
        </>
      )
      break
    case "profile":
      body = (
        <>
          <circle cx="12" cy="8.2" r="4" {...rectStroke} />
          <path d="M4.5 20.5c0-4 3.4-6.8 7.5-6.8s7.5 2.8 7.5 6.8" {...s} />
        </>
      )
      break
    case "plus":
      body = <path d="M12 5v14M5 12h14" {...s} />
      break
    case "mic":
      body = (
        <>
          <rect x="9" y="3" width="6" height="11" rx="3" {...rectStroke} />
          <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" {...s} />
        </>
      )
      break
    case "send":
      body = <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" {...stroke(2.3)} />
      break
    case "close":
      body = <path d="M6 6l12 12M18 6 6 18" {...stroke(2)} />
      break
    case "chevron-down":
      body = <path d="M6 9l6 6 6-6" {...s} />
      break
    case "chevron-up":
      body = <path d="m6 15 6-6 6 6" {...s} />
      break
    case "chevron-end":
      body = <path d="m9 6 6 6-6 6" {...s} />
      break
    case "check":
      body = <path d="m5 12.5 4.5 4.5L19 7.5" {...stroke(2.2)} />
      break
    case "list-check":
      body = (
        <>
          <path d="M9 6h11M9 12h11M9 18h11" {...s} />
          <path d="M4 6l.8.8L6.5 5M4 12l.8.8 1.7-1.8M4 18l.8.8 1.7-1.8" {...s} />
        </>
      )
      break
    case "calendar":
      body = (
        <>
          <rect x="3.5" y="5" width="17" height="15" rx="3" {...rectStroke} />
          <path d="M3.5 10h17M8 3v4M16 3v4" {...s} />
        </>
      )
      break
    case "shield":
      body = (
        <path
          d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6z"
          {...s}
        />
      )
      break
    case "check-circle":
      body = (
        <>
          <circle cx="12" cy="12" r="8.5" {...rectStroke} />
          <path d="m8.5 12.2 2.4 2.3 4.6-4.8" {...s} />
        </>
      )
      break
    case "clock":
      body = (
        <>
          <circle cx="12" cy="12" r="8.5" {...rectStroke} />
          <path d="M12 7.5V12l3 2" {...s} />
        </>
      )
      break
    case "hand":
      body = (
        <path
          d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11.5v-2a1.5 1.5 0 0 1 3 0V12M14 10.5a1.5 1.5 0 0 1 3 0V12M17 11.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.8-2.4L4.6 15.2a1.5 1.5 0 0 1 2.2-2L8 14.5"
          {...s}
        />
      )
      break
    case "keyboard":
      body = (
        <>
          <rect x="2.5" y="6" width="19" height="12" rx="2.5" {...rectStroke} />
          <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8" {...s} />
        </>
      )
      break
    case "lock":
      body = (
        <>
          <rect x="5" y="11" width="14" height="9" rx="2.5" {...rectStroke} />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" {...s} />
        </>
      )
      break
    case "document":
      body = (
        <>
          <path
            d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"
            {...rectStroke}
          />
          <path d="M14 3v5h5" {...s} />
        </>
      )
      break
    case "expand":
      body = <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" {...stroke(2)} />
      break
    case "agent-cursor":
      body = (
        <path
          d="M4 3l15 7.2-6.4 1.7L9.6 18z"
          fill="#09C8B8"
          stroke="#fff"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      )
      break
    default: {
      const _exhaustive: never = name
      void _exhaustive
      body = null
      break
    }
  }

  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title ? <title>{title}</title> : null}
      {body}
    </svg>
  )
}