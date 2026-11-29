# Opero: split ownership

This repo splits into house (backend) and page (frontend), owned separately, sharing a socket contract. Before touching `src/` or `frontend/`, or opening a pull request, read:

- [.cursor/rules/split-ownership.mdc](.cursor/rules/split-ownership.mdc) — zones, the contract's add-only rule, the three pull request types, and what "done" means.
- [.cursor/agents/boundary-reviewer.md](.cursor/agents/boundary-reviewer.md) — the pass/fail rules a diff is checked against.
- [.cursor/agents/review-session.md](.cursor/agents/review-session.md) — how a pull request is reviewed, verified, and auto-merged.
- [.cursor/agents/verification-agent.md](.cursor/agents/verification-agent.md) and [.cursor/rules/verify-after-build.mdc](.cursor/rules/verify-after-build.mdc) — when a finished build needs a UI drive before it's accepted.

Run `npm run lanes` and `npm test` before opening any pull request. Never review, verify, or merge a pull request you built in this same session — that is always a fresh session's job.
