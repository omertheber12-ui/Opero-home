export type IconName =
  | "home"
  | "computer"
  | "vault"
  | "profile"
  | "plus"
  | "mic"
  | "send"
  | "close"
  | "check"
  | "chevron"
  | "hand"
  | "lock"
  | "list-check"
  | "calendar"

export function operoMark(size = 28): string {
  return `<svg class="opero-mark" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
    <rect width="28" height="28" rx="8" fill="var(--navy)"/>
    <rect x="5" y="5" width="18" height="18" rx="5" fill="#fff"/>
    <circle cx="14" cy="14" r="6.5" fill="var(--stage)"/>
    <circle cx="11.6" cy="13.4" r="1.5" fill="var(--mint)"/>
    <circle cx="16.4" cy="13.4" r="1.5" fill="var(--mint)"/>
  </svg>`
}

export function icon(name: IconName): string {
  const paths: Record<IconName, string> = {
    home: `<path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19z"/>`,
    computer: `<rect x="3" y="4" width="18" height="12.5" rx="2.5"/><path d="M8.5 20.5h7M12 16.5v4"/>`,
    vault: `<rect x="3.5" y="4" width="17" height="15" rx="3"/><circle cx="12" cy="11.5" r="3.2"/>`,
    profile: `<circle cx="12" cy="8.2" r="4"/><path d="M4.5 20.5c0-4 3.4-6.8 7.5-6.8s7.5 2.8 7.5 6.8"/>`,
    plus: `<path d="M12 5v14M5 12h14"/>`,
    mic: `<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>`,
    send: `<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>`,
    close: `<path d="M6 6l12 12M18 6 6 18"/>`,
    check: `<path d="m5 12.5 4.5 4.5L19 7.5"/>`,
    chevron: `<path d="M6 9l6 6 6-6"/>`,
    hand: `<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12"/>`,
    lock: `<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`,
    "list-check": `<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l.8.8L6.5 5M4 12l.8.8 1.7-1.8M4 18l.8.8 1.7-1.8"/>`,
    calendar: `<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`,
  }
  const size = name === "list-check" || name === "calendar" ? 18 : 24
  return `<svg class="icon icon-${name}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}