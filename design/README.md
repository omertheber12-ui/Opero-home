# Opero design handoff

Drop this whole folder into the root of your Opero repo (so you get `design/` and `.cursor/rules/`).
Cursor then loads `.cursor/rules/opero-design.mdc` automatically for UI work.

| Folder | What's inside |
| --- | --- |
| `screens/` | PNG of every screen and state, numbered. 01–05 intro · 10–11 Home · 20–41 Insurance (desktop) · 50–54 phone width (old) · 60 components sheet · 70–78 sign-in card in chat · 80–88 Vault · 90–107 phone app (PWA), incl. Hebrew |
| `docs/PHONE-APP.md` | Spec for the phone app: icon, sign-in, navigation, agent screens, account, RTL |
| `docs/` (add) | Export the "Opero — UI Handoff Spec" doc as Markdown (Export menu in the doc) and save it here as `UI-SPEC.md` — it covers the desktop screens, agent panel, sign-in card and Vault |
| `design-source/` | The design files (`*.dc.html`) with exact values and copy. Reference only — they need the design tool's runtime to render, so read them, don't run them |
| `assets/icons/` | Ready PWA icons: 1024, 512, 192, apple-touch 180, maskable 512, favicon 32, SVGs |
| `assets/logo/` | Logo mark, wordmark, agent face (SVG) |
| `assets/video/` | Intro video (still has the Veo watermark) |

## Suggested first prompt in Cursor

> Read design/README.md, design/docs/PHONE-APP.md and the rule opero-design. Then implement section 3 (Home and navigation) for the phone layout, matching design/screens/96-phone-home.png and 97-phone-home-product-switcher.png. Use CSS variables for all colours and logical properties for RTL.

Work one section at a time and compare against the PNG after each.
