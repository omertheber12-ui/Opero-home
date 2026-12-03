# Home topbar wordmark (no product switcher)

On Home, the topbar shows the full Opero wordmark (icon + PERO). There is no product dropdown, no product sheet, and no topbar account avatar. Account stays reachable from the bottom tab bar.

## Sub-features

- `home-wordmark` shows the icon + PERO wordmark in `#topbar` on `#home`.
- `home-no-product-open` means `#home-product-open` is gone.
- `home-no-avatar` means `#account-open` is not visible on Home.
- `home-no-product-sheet` means `#product-sheet` and Switch product / Opero Business / Opero Health sheet copy are gone.
- `home-tab-account` opens Account from `#tab-bar`.

## How to get to it (user POV)

- Open Opero at `http://127.0.0.1:8788`, finish or skip intro, land on Home (`#home`).
- Look at the topbar for the wordmark; confirm there is no Home product chevron and no avatar.
- Use the bottom tab bar Account control to open Account.

## Driving it with verify-opero / control-ui

Preconditions:

- House healthy on `127.0.0.1:8787` and page on `127.0.0.1:8788` (fake house OK).
- `node .cursor/skills/verify-opero/bin/drive.mjs doctor` passes.
- Phone viewport ~390×844. Hard-refresh so latest `frontend/` files load.

- **Wordmark.** Navigate to `#home`. Confirm `.wordmark` / brand link shows Opero heading and visible `.pero` text `PERO`. Capture `evidence/home-wordmark/`.
- **No product open.** Assert `#home-product-open` is null. Capture `evidence/home-no-product-open/`.
- **No avatar.** Assert `#account-open` is not visible on Home. Capture `evidence/home-no-avatar/`.
- **No product sheet.** Assert `#product-sheet` is null and Switch product / Opero Business / Opero Health switcher copy is absent. Capture `evidence/home-no-product-sheet/`.
- **Tab Account.** Click the Account tab in `#tab-bar`. Hash is `#account` and Account view is shown. Capture `evidence/home-tab-account/`.

## Gotchas

- Intro may still be active on a first visit; skip or enter Home before checking the topbar.
- `#account-open` remains in the DOM for other shells; on Home it must be hidden via CSS (`topbar[data-shell="home"] #account-open { display: none }`), not necessarily removed.
- A static HTML grep alone is not a pass. Drive the live page and record visibility.
