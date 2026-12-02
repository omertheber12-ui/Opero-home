# Opero design rules

Source of truth for visuals: `design/screens/*.png` (numbered by screen and state) and
`design/design-source/*.dc.html` (exact sizes, colours and copy). Written spec: `design/docs/`.
When a screen exists in `design/screens`, match it. Do not invent new styles.

## Tokens (use CSS variables, never raw hex in components)

| Token | Value | Use |
| --- | --- | --- |
| --navy | #293754 | Primary text, primary buttons, logo, summary card |
| --navy-hover | #1A2440 | Hover on navy |
| --mint | #09C8B8 | Robot eyes, status dots, LIVE, highlight outlines. Never as text on white (fails contrast) |
| --mint-light | #5CE1D4 | Positive numbers on navy |
| --mint-tint | #EAF9F7 | Highlighted rows, agent icon tile |
| --good-text | #0B6B63 | "Good" chips, approved check |
| --amber-tint / --amber-text | #FFF1DE / #8A4B00 | "Renews" / "Duplicate" chips |
| --bg | #F5F7FA | Page background |
| --surface | #FFFFFF | Cards, panels |
| --surface-2 | #EEF1F5 | Tab track, agent chat bubbles (desktop), active nav |
| --border | #E3E7EE | Card borders |
| --border-strong | #D5DBE4 | Secondary buttons, inputs, dashed "coming soon" |
| --text-2 | #4A5672 | Body copy |
| --text-3 | #5E6A82 | Labels, timestamps |
| --stage | #0B111D | Agent's-computer full-screen view |
| --danger | #B3261E (bg tint #FCE8E6, text #8C1D18) | Delete only |

Type: Inter 400–700 for UI; Inter Tight 800 for display headings and the "PERO" wordmark.
Hebrew: Heebo (Inter has no Hebrew glyphs).
Radii: pills 999px (buttons, tabs, inputs), 24px summary card, 20px cards, 16–18px small cards, 12–14px rows.
Spacing in steps of 4. Minimum hit target 44px.

## Logo
Inline SVG, never the PNG:
`<svg viewBox="0 0 100 100"><rect width="100" height="100" rx="46" fill="#293754"/><rect x="22.8" y="17.4" width="54.8" height="64.6" rx="27" fill="#fff"/><circle cx="50" cy="50.5" r="24.6" fill="#000"/><circle cx="42" cy="50" r="4.9" fill="#09C8B8"/><circle cx="57.6" cy="49.6" r="4.9" fill="#09C8B8"/></svg>`
Wordmark = mark + "PERO" (Inter Tight 800, letter-spacing -0.02em). The wordmark always stays left-to-right, also in Hebrew.
Agent avatar = black circle with two mint eyes.

## Agent screen template (every agent)
Results always in this order: The short version (navy card, one plain sentence) → Needs your OK (Approve + secondary) → details → What Opero did (timestamped log).
Agent status is one shared value (Working / Done / Needs you / Paused) shown in header, panel and computer card.
The live "Agent's computer" view is the main trust feature: always one tap away.

## Phone app (PWA) rules
- Respect safe areas: `padding-top: env(safe-area-inset-top)` on the header, `padding-bottom: env(safe-area-inset-bottom)` on the tab bar and composer. Use `viewport-fit=cover`.
- Bottom tab bar: Home · Vault · Account. Product switcher (Home / Business / Health) is the title button "Home ▾" that opens a bottom sheet.
- Agent screens are pushed screens with a back button and no tab bar. Top: segmented switch "What Opero found | Chat" (unread badge on Chat). Composer pinned to the bottom of both views.
- All text inputs ≥ 16px (stops iOS zoom). `-webkit-tap-highlight-color: transparent`; `overscroll-behavior: none`.
- No fake status bar or keyboard.

## RTL / Hebrew
- Use logical properties only: `margin-inline-start`, `padding-inline`, `inset-inline-end`, `text-align: start`. Never `left/right` for layout.
- Set `dir="rtl"` and `lang="he"` on `<html>` when Hebrew is on. Back/forward chevrons flip; prices and the logo stay LTR (wrap amounts in `<bdi>`).

## Accessibility
Real `<button>`, `<a>`, `<input>` with `<label>`. `aria-label` on icon-only buttons. Text contrast ≥ 4.5:1.
`role="switch"` + `aria-checked` for toggles, `role="dialog" aria-modal` for sheets and the full-screen view.
Respect `prefers-reduced-motion` (no pulsing dots, no intro autoplay).

## Copy voice
Short, plain, calm. The agent explains why before asking for anything. Never "we" for the agent's actions; the agent says "I".
Money changes always need the user's OK: never write UI that pays, signs or cancels without an Approve step.