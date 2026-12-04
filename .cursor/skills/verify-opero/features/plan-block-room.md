# Plan on Found (former Mission plan-block)

**Prior desk layout.** The old `.plan-block` under Mission `#thread` (40% max-height) was removed with the phone agent push. Plan End and steps now live on the **What Opero found** tab (`#panel-found`). Chat holds `#thread` only.

## Sub-features

- `plan-shows-content` — On Found, `#end` and `#steps` are readable (scroll `#panel-found` if needed). Do not assert `.plan-block` height.
- `fixed-window-with-plan` — Document still does not scroll; on Chat, `#thread` scrolls; composer stays pinned. Overlaps [phone-ui-shell](./phone-ui-shell.md) scroll claim.

## How to get to it (user POV)

- Open agent (`#house` / `#insurance` or Home → agent).
- **Found:** End + steps. **Chat:** tall thread + composer.

## Driving it with control-ui

Preconditions: doctor exit 0; live plan (End filled, ≥1 step) when proving plan content.

1. Viewport ~390×844. Open agent push screen.
2. **Found:** Confirm `#end` and step text in `#steps` visible (scroll `#panel-found`).
3. **Chat:** Confirm no document scroll; `#thread` can overflow; composer visible.
4. Do **not** measure `.plan-block` — selector is gone.

Proof: `evidence/plan-block-room/` or reuse `phone-scroll-safe-area/` + agent Found snapshot.

## Gotchas

- Without a live plan, `plan-shows-content` is Not checked.
- Spec text in older claims that mentions `.plan-block` or “Plan under the composer” is stale.
