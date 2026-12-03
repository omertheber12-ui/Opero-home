# Joint socket certificate

> Merged from `2026-12-03-house-socket-certificate.md` and `2026-12-03-page-socket-certificate.md`. This is the only socket either side may use. It is not a second design. House roles stay as named in the house plan. Stage 3 locked the match; no house redesign.

**Goal:** One shared websocket contract for Home, Chat, and the computer.

**Scope:** One socket. Page sends `ClientFrame`. House sends `ViewState`. Vault and Account get no frames. Dock only changes the local route. Not-built screens say exactly: `This screen is not built yet`.

---

```mermaid
flowchart LR
  page[Page] -->|mission steer answer driver| house[House]
  house -->|state| page
  dock[Dock Vault Account] -->|local route only| notBuilt[Not built yet]
```

## Frames the page sends (page → house)

One outgoing union: `ClientFrame`. Variants and fields:

| `type` | Fields | Screen action |
| --- | --- | --- |
| `mission` | `text: string` | Composer send on Home / Chat, or insurance prompt |
| `steer` | `text: string` | Plan chips or "Change the plan…" on the computer |
| `answer` | `action: "approve" \| "not-now" \| "review"` | Chat "Approve"; Home / Chat "Not now"; Home "Review with Opero" |
| `driver` | `who: "user" \| "agent"` | Computer "Take over" (`user`); "Give back to Opero" (`agent`) |

`text` and `action` / `who` are always present on a frame the page sends. The page does not send empty `text`.

`review` is a valid `answer` action. The house accepts it and leaves state unchanged. The page may turn Review into a follow-up `mission` instead; that is page choice, not a new frame type.

## Frames the house sends (house → page)

One outgoing shape: `ViewState`. Field names:

| Field | Shape | Screen use |
| --- | --- | --- |
| `type` | `"state"` | Accept only this house→page type |
| `greeting` | `string` | Home / empty Chat hello |
| `homeLine` | `string` | Home headline |
| `needs` | `{ title: string; body: string; actions: Array<"approve" \| "not-now" \| "review"> } \| null` | Needs / approval card |
| `now` | `{ step: number; total: number; line: string; site: string } \| null` | Now card, status strip, computer step row |
| `today` | `string[]` | Home activity list |
| `next` | `string` | Home "Next up" |
| `thread` | `Array<{ role: "user" \| "agent"; text: string }>` | Chat bubbles |
| `plan` | `{ end: string; steps: Array<{ id: string; text: string; done: boolean }>; current: number } \| null` | Mission card / plan sheet |
| `phase` | `"idle" \| "running" \| "waiting" \| "signing-in"` | Running vs signing cover |
| `driver` | `"user" \| "agent"` | Take over vs give back |
| `screen` | `{ hidden: boolean; image: string \| null }` | Jpeg stream / thumb; when `hidden` is true, hide jpeg and show signing-in |

Every push is a full `ViewState` JSON object. Connect and later screen polls use the same shape. The jpeg is `screen.image` (base64, no data-URL prefix). Outgoing `ViewState` always includes every field above. Use empty strings, empty arrays, or `null` — do not omit keys.

## Order

On `mission` or `steer`:

1. House appends the person line to `thread`.
2. House gets the conversation reply and appends it to `thread`.
3. House publishes `ViewState` so the reply is visible on the page.
4. Then the planner runs.
5. Then the worker starts. The first reply does not wait for the worker or the jpeg.

The page expects a `ViewState` where `thread` already holds the person line and the agent reply before `plan` appears or updates for the run. Later pushes may add or revise `plan`, `now`, `today`, `needs`, and `screen` while the worker runs.

On connect, the house sends current `ViewState` once. The page waits for that one full `ViewState` before drawing house-backed screens. While not idle, the house polls the screen and sends `ViewState` again with updated `screen` (and `signing-in` cover when the password field is up).

## When a field is missing

**Incoming to the house (ClientFrame):**

- Frame is not JSON: ignore. Keep the socket open.
- JSON with unknown or missing `type`: ignore. Keep the socket open.
- Known `type` but a required field is missing or the wrong kind (`text` on `mission`/`steer`, `action` on `answer`, `who` on `driver`): ignore that frame. Do not change state.
- `answer` with `action: "review"`: no state change (fall through).
- `answer` with `action: "approve"` when there is no current plan: no worker start.

**Incoming to the page (ViewState):**

- Frame is not JSON: ignore. Keep the socket open.
- JSON whose `type` is not `"state"`: ignore. Keep the socket open.
- Known `type: "state"` but a field is missing or the wrong kind: treat that field as empty — empty string, empty array, or `null` — and keep drawing the rest. Do not close the socket.
- `needs` null or incomplete: no needs / approval card.
- `now` null: no Now card, status strip, or computer step line.
- `plan` null: no mission card / plan sheet.
- `thread` missing or empty: empty Chat.
- `screen.image` null and `screen.hidden` false: computer shows a connecting fallback, not a jpeg.
- `screen.hidden` true: never paint jpeg; show the signing-in cover; Take over stays disabled.

The page never sends a `ClientFrame` with a missing required field.

## What neither side will send

- No Vault frames and no Account frames. Dock Vault / Account only changes the local route to the not-built screen (`This screen is not built yet`).
- No frames for dock Home / Chat / Computer, Watch, close computer, plan open / close, or attach / mic (those stay local or dead on the page).
- No separate socket types for conversation, planner, worker, checker, HomeAgent, or session-log. Those stay inside the house.
- No `steer` or `answer` from the house (page → house only).
- No house→page types from the page.
- No vault values, passwords, API keys, or secret text on any field.
- No second house→page message type besides `ViewState` (`type: "state"`).
- No second page→house message type besides `mission`, `steer`, `answer`, and `driver`.

## Page-local-only behaviors

These screens and controls do **not** get a new socket frame. They stay on the page:

| Behavior | Mapping |
| --- | --- |
| Dock Vault / Account | Local route only. Copy: `This screen is not built yet`. No socket. |
| Dock Home / Chat / Computer | Local route / screen switch only. No socket. |
| Watch, close computer, plan sheet open / close | Local UI only. No socket. |
| Attach / mic | Local or dead. No socket. |
| Home "Review with Opero" | Sends existing `answer` with `action: "review"`. Page may later send a `mission`; not a new frame type. |
| Jpeg / computer stream | Already `screen` on `ViewState`. No separate jpeg frame. |

No frontend-only frame was left without a house match. Every page send maps to an existing `ClientFrame` variant the house already speaks.
