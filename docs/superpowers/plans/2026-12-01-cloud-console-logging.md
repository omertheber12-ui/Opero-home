# Cloud Console Logging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a preview or production cloud call fails or is best-effort-swallowed, Vercel Runtime Logs show one JSON line with `level`, `where`, and a safe `message` so operators can debug without guessing.

**Architecture:** One small `logCloud` module in the house zone redacts sensitive fields and emits structured JSON to `console.error` / `warn` / `info`. Cloud HTTP handlers, the cloud house runner, Browserbase computer paths, and work-status store writes call it on paths that used to swallow errors while keeping today’s resilient behavior (requeue, next poll, same HTTP statuses). An always-on Cursor rule documents when house and cloud code must log and what must never appear in logs.

**Tech Stack:** Node `console` (JSON one-liners), Vitest under `test/`, TypeScript in `src/cloud/` and `src/log/`, Cursor `.mdc` rule in `.cursor/rules/`.

**Locked choices:** Option A only (no Sentry). House-zone PR only. No `frontend/` or contract edits.

```mermaid
flowchart LR
  page[Page on preview] -->|POST /api/send GET /api/events| api[Vercel API routes]
  api --> house[Cloud house Redis Browserbase]
  house --> logCloud[logCloud JSON line]
  logCloud --> logs[Vercel Runtime Logs]
  you[You] --> logs
  rule[Cursor cloud-logging rule] -->|guides edits| house
```

---

## File map

| File | Role |
| --- | --- |
| `src/log/cloud-log.ts` | `logCloud` + `redactForCloudLog`; levels `error` \| `warn` \| `info` |
| `test/cloud-log.test.ts` | Shape, levels, redaction, reserved core fields |
| `src/cloud/http.ts` | Kick, env build, recover, work-status parse failures |
| `src/cloud/house.ts` | Wake, inbound, run, vault cleanup, screenshot, requeue, store save |
| `src/cloud/computer.ts` | Browserbase retrieve, release, liveView soft failures |
| `.cursor/rules/cloud-logging.mdc` | alwaysApply logging policy for agents |
| This plan | Execution checklist (shipped with house PR) |

---

## Tasks

### Task 1: Logger + tests

**Commits:** `fea745b` (`feat(house): add structured cloud console logger`), `475dbe3` (`fix(house): protect cloud log core fields and screenshot key`)

- [x] **Done** — Added `test/cloud-log.test.ts` (format, levels, redaction, `screenshot` key, core field protection).
- [x] **Done** — Implemented `src/log/cloud-log.ts` with optional `fields` and `err` text only.

### Task 2: Wire HTTP + house swallowed paths

**Commit:** `4ff091c` (`feat(house): log cloud HTTP and house soft failures`)

- [x] **Done** — `logCloud` on kick, env build, recover, work-status parse in `src/cloud/http.ts`.
- [x] **Done** — `logCloud` on wake, inbound, run, vault cleanup, screenshot, requeue, scheduler kick, store save in `src/cloud/house.ts`.
- [x] **Done** — Console spies in `test/cloud-api.test.ts` and `test/cloud-house.test.ts`.

### Task 3: Store / computer soft failures

**Commit:** `27488e0` (`feat(house): log Browserbase and store soft failures`)

- [x] **Done** — Browserbase retrieve, release, liveView soft paths in `src/cloud/computer.ts`.
- [x] **Done** — Work-status save failure logged from `src/cloud/house.ts` (`store.set`); tests in `test/cloud-computer.test.ts`.

### Task 4: Cursor rule

**Commit:** `f96c9d7` (`docs(house): require structured cloud logging in Cursor rules`)

- [x] **Done** — `.cursor/rules/cloud-logging.mdc` with `alwaysApply: true`, boundaries, and must-not-log list.

### Task 5: Plan doc + ship

- [x] **Done** — This plan doc; `npm run lanes`; `npm test`; house PR `house/cloud-console-logging` (class `behavior`).

---

## PR claims

- Class: `behavior`
- Cloud soft failures that were previously silent emit one JSON log line via `console` with `level` and `where`
- Vault values, API keys, and mission bodies are not logged
- Cursor agents get an always-on rule naming when house/cloud code must log

## Out of scope

- Sentry, log drains, frontend console logging
- Changing local WebSocket house logging in this PR
- Changing user-visible copy except via existing agent error paths