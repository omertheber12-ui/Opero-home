# Home, Account, and Vault tabs

Phone bottom tabs and related chrome missing from older maps: Home (agents + product switcher), Account (prefs), Vault (logins).

## Sub-features

- `home-tabs` — `#home` shows `#tab-bar` Home · Vault · Account; agent list / OK banner when applicable.
- `product-switcher` — Home title opens product sheet (Opero Home selected; others SOON).
- `account-prefs` — `#account` has name, language, explanation level; Vault deep link; no phone auth fields required.
- `vault-tab` — `#vault` search / entries / add login; trust band; tab bar visible.

## How to get to it (user POV)

- Open `#home` at ~390×844 (not empty hash).
- Use bottom tabs or header product / avatar controls.

## Driving it with control-ui

Preconditions: doctor OK; `OPERO_URL` or local page.

1. `#home` — `#tab-bar` visible; open product sheet if testing switcher; close via scrim/Escape.
2. `#account` — name / language / level controls; Vault row → `#vault`.
3. `#vault` — heading Vault; search; add login control present.

Proof under `evidence/home-account-vault/` or per-tab snapshots.

## Gotchas

- Automation empty hash may open house agent — force `#home` for tab bar.
- Sign-out / Delete account / phone OTP are out of scope until auth ships.
