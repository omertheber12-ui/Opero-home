# Opero + OpenClaw home brain — design

Date: 2026-12-04

```mermaid
flowchart TB
  you[Customer] --> page[Opero page UI]
  page -->|Opero socket| host[Opero Home host]
  host -->|embed and map| claw[OpenClaw]
  claw --> mem[Memory and dreaming]
  claw --> tx[Transcripts and tools]
  claw --> auto[Automations]
  claw --> browser[Browser]
  host -->|ViewState projection| page
```

## Product shape

Opero is the home product. OpenClaw is the engine under it — not a fork, not a second memory/logs/routines system.

| Piece | Owns |
| --- | --- |
| Page (`page/`) | UI: empty chat polish, composer, activity stream paint |
| House host (`house/`) | Embed Gateway, map `mission`/`steer` ↔ OpenClaw, project `ViewState` |
| OpenClaw | Chat brain, browse/tools, USER/MEMORY/daily notes, transcripts, automations |

## Empty chat polish (page)

- Shared face: black orb + two mint eyes on `.agent-avatar` and `#dock-opero`
- Soft cyan glow behind hero avatar; blue-white ambient
- Hero lower; prompt chips just above composer, `fit-content`, leading icons
- Composer typing must not wipe on redraw; send button appears when text is non-empty

## Chat + steer + activity

- Chat-only steer (no editable goal card)
- Mid-run composer messages steer the active OpenClaw run
- Live crumbs under the agent bubble from tool/agent events via `ViewState` (add optional `activity` field in a contract PR if needed)

## Memory / logs / routines

Prefer OpenClaw (memory files, dreaming, SQLite transcripts, automations, standing intents). Opero projects for UI via RPC — does not duplicate into `facts.json` / custom jsonl unless a proven gap appears.

## Out of scope

Multi-conversation history sidebar; BrowserBase as default browser; page talking to Gateway directly; hybrid OpenClaw+Stagehand.
