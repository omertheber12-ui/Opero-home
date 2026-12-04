export function icon(
  name:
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
    | "shield"
    | "clock",
): string {
  const paths: Record<string, string> = {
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
    shield: `<path d="M12 3.5 19 7v6c0 5-3.5 8.5-7 9.5-3.5-1-7-4.5-7-9.5V7z"/>`,
    clock: `<circle cx="12" cy="12" r="8"/><path d="M12 8v4.2l2.8 1.8"/>`,
  }
  return `<svg class="icon icon-${name}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`
}