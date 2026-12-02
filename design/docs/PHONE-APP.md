# Opero phone app (PWA) — design spec

Screens: `design/screens/90-*.png` to `107-*.png`. Source: `design/design-source/Phone*.dc.html`, `He*.dc.html`, `AppIcon.dc.html`.
Frame: 390×844 (iPhone 14). Safe areas: 47px top, 34px bottom — implement with `env(safe-area-inset-*)`, not fixed numbers.

## 1. App icon and launch screen (90, 91)

- The icon is the Opero mark full-bleed: navy #293754 ground, white rounded window, black face, mint eyes. No text, no transparency.
- Files are ready in `design/assets/icons/`: `icon-1024.png`, `icon-512.png`, `icon-192.png`, `apple-touch-icon.png` (180), `icon-maskable-512.png` (content inside the 80% safe circle), `favicon-32.png`, plus SVG sources.
- Manifest: `icons` with 192 and 512 (`purpose: "any"`) and the maskable 512 (`purpose: "maskable"`). `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`.
- Launch screen: #F5F7FA background, wordmark centred (mark 64px + "PERO" 56px), tagline "Life without bureaucracies.", three small progress dots 74px above the bottom. Keep manifest `background_color: #F5F7FA` so there is no colour flash.
- Recommendation: set `theme_color` to #F5F7FA (not navy) so the status bar blends with the light header.

## 2. First-time sign-in, after the intro (92–95)

Order: Intro → Welcome → Phone number → SMS code → Your name → Home. Steps show "Step n of 3" and a back button.

| Screen | Content | Notes |
| --- | --- | --- |
| Welcome | Mark 112px, H1 "Life without bureaucracies.", line "Sign in so your agents can work for you, and only for you." Buttons: Continue with phone number (primary), Continue with Apple, Continue with Google. Terms line. | Buttons 54px pills, stacked at the bottom above the safe area |
| Phone number | H1 "What's your phone number?", "+972" prefix chip + `type=tel` input, `autocomplete="tel-national"`, primary "Send code" | Input 56px, 17px text |
| SMS code | H1 "Enter the code", "Sent to … Change", 6 boxes, "Resend code in 0:24", primary "Verify" | One real input with `autocomplete="one-time-code"` and `inputmode="numeric"`; the boxes are just its display. Auto-submit at 6 digits |
| Your name | H1 "What should Opero call you?", name input, Language segmented control (English / עברית), "Notify me when something needs your OK" switch, primary "Start" | Language choice flips the app to RTL immediately |

Apple/Google skip the number and code steps and land on "Your name".

## 3. Home and navigation (96, 97)

- Header: title button = mark + "Home" + chevron (opens the product switcher). Right: 44px avatar with status dot → Account.
- Greeting H1 32px + one line.
- Navy banner "{n} Things need your OK" → opens that agent. Hidden when n = 0.
- "Your agents": one white grouped list, 72px rows: icon tile, name, status line (dot + text), chevron.
- "Coming soon": dashed group, 56px rows, not tappable.
- Bottom tab bar: Home · Vault · Account, 24px icons + 11px labels, active = navy filled icon, background white 96%, top border.
- Product switcher (97): bottom sheet with grabber, title "Switch product", close button, radio rows Opero Home (selected, 2px navy border, check), Opero Business and Opero Health (disabled, "SOON"). Scrim rgba(15,22,38,.45); tapping it closes.

## 4. Agent screens (99, 100, 103)

- Pushed screen, no tab bar. Header: back, agent face 36px, name + status line (ellipsis), 44px monitor button with live dot → full-screen computer.
- Segmented switch under the header: "What Opero found" | "Chat" (badge with unread count). Remember the last chosen view per agent.
- What Opero found: the desktop results in one column — short version (navy, 20px text), Needs your OK cards with a 2-column button row (Approve / Ask), then details and What Opero did.
- Chat: a compact "Agent's computer" strip (mini thumbnail, LIVE badge, current task, "Watch"), then messages bottom-aligned. Agent bubbles white with a border; user bubbles navy.
- Composer pinned above the home bar in both views. In "What Opero found" it is a tap target that switches to Chat and focuses the input.
- House agent (103): same template; the mission text must wrap (`overflow-wrap: anywhere`), never be cut off.

## 5. Agent's computer full screen (101, 102)

Dark stage #0B111D. Top: Close (44px), title + LIVE/PAUSED chip, Pause/Resume. Stream fitted to width with the agent's cursor; current action line under it; hint "Pinch to zoom. Turn your phone sideways for a bigger view."; Steps list (done / current / upcoming); footer "The agent never pays, signs or cancels anything without your OK."

## 6. Account (98)

Large title "Account". Profile card (avatar, name, phone, Edit). Groups: Preferences (Language, How much Opero explains — Short / Balanced / Detailed, replacing the old number "Level"), Notifications (two switches), Security (Vault → count, Signed-in devices). Then Sign out and Delete account (red).

## 7. Hebrew / RTL (104–107)

- `dir="rtl"` on `<html>`, Heebo font, logical CSS properties everywhere.
- Chevrons flip. The wordmark, "LIVE" badge and amounts stay LTR (`<bdi dir="ltr">−₪142</bdi> לחודש`).
- Copy uses plural address ("שלכם") to stay gender-neutral.
- Only Welcome, Home, What Opero found and Chat are drawn in Hebrew; build every other screen with the same rules.

## Native feel checklist

- `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`
- `apple-mobile-web-app-capable`, `display: "standalone"`, `start_url` = Home.
- Inputs ≥ 16px; `-webkit-tap-highlight-color: transparent`; `overscroll-behavior: none` on the app shell; `touch-action: manipulation` on buttons.
- Sheets slide up 250ms ease-out; respect `prefers-reduced-motion`.
- Keep tab bar and composer inside the safe area; scroll only the middle region.
