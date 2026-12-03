# Opero verification map

This directory is the maintained source for verifying Opero. Read the index, then use the matching feature file. Claims that a file does not name are still driven and reported as unmapped.

## Baseline preconditions (main-v2)

- One house process: `npm run dev` on `http://127.0.0.1:8787` serves the page (`/page/…`) and the WebSocket.
- There is no separate `npm run dev:page` / 8788 on this branch. Doctor and drives use **8787**.
- Do not start a second house. Do not kill a process by name.
- Prefer phone viewport 390×844.
- Load `XAI_API_KEY` from `.env.local` when a live reply or plan is required.

## Driving conventions

- Prefer ARIA roles, dock `aria-label`s, and stable element ids (`#composer-input`, `#needs-not-now`, `#take-over`, `#dock-vault`) over coordinates.
- Capture action + resulting state under `.cursor/skills/verify-opero/evidence/`.
- A missing precondition is recorded on that feature. Do not swap in a different path and call it the same claim.

## This build — Stage 5 home / chat / computer (main-v2)

Drive the claims in [docs/verification-claims.md](../../../../docs/verification-claims.md) under "This build — Stage 5 home / chat / computer (main-v2)".

- [Stage 5 Home Chat Computer](./stage5-home-chat-computer.md) — greeting, reply-before-plan, needs → answer, computer jpeg/driver/signing-in, vault/account not-built, bad frames ignored.

## Older map entries (prior product)

Prior feature files below describe the pre-rebuild shell. Do not treat them as a pass for Stage 5 unless those claims were driven on this branch.

- [House shell](./house-shell.md)
- [Computer takeover](./computer-takeover.md)
- [Socket stays open](./socket-stays-open.md)
- [Live conversation](./live-conversation.md)
- [Challenge and status](./challenge-and-status.md)
- [Completion and safety](./completion-and-safety.md)
- [Frontend split](./frontend-split.md)
- [Fixed conversation window](./fixed-conversation-window.md)
- [Plan block room](./plan-block-room.md)
- [Remove Grok key overlay](./remove-grok-key-overlay.md)
