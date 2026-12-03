# Stage 5 — Home, Chat, Computer (main-v2)

Rebuild screens speak only the joint socket certificate. Home, Chat, and Computer paint from `ViewState`. Vault and Account stay local not-built copy.

## Sub-features

- `home-greeting` shows `ViewState.greeting` / home content after the first state push.
- `reply-before-plan` shows the Chat thread reply before plan work continues.
- `needs-answer-map` maps Approve / Not now / Review to `answer` frames; Not now dismisses the card on Home locally.
- `computer-screen-driver` paints jpeg from `screen.image`, sends `driver` on Take over / Give back, and shows signing-in when `screen.hidden`.
- `vault-account-local` shows exactly `This screen is not built yet` with no vault/account frames.
- `socket-ignore` keeps the socket open after bad or unknown frames.

## How to get to it (user POV)

- Open `http://127.0.0.1:8787/#home` (one house process serves page + socket on this branch).
- Use the dock for Chat, Computer, Vault, and Account.
- Send a mission from the Chat composer.

## Driving it with control-ui

Preconditions:

- `npm run dev` is up on `127.0.0.1:8787` and serves `page/index.html` at `/`.
- Doctor for this branch confirms the Opero page paints after one `ViewState` (greeting or Live chat chrome).
- Prefer phone viewport 390×844 when capturing evidence.

Claims (full text in [docs/verification-claims.md](../../../../docs/verification-claims.md) under Stage 5):

- **Home greeting.** Open `#home`. Proof: greeting text from `ViewState` is visible. Evidence: `evidence/stage5-home-greeting/`.
- **Reply before plan.** Open `#chat`, send a short mission. Proof: user then agent lines in the thread before any plan card update. Evidence: `evidence/stage5-reply-before-plan/`.
- **Needs actions.** With `needs` present, press Review / Approve / Not now. Proof: outgoing `answer` frames; Home Not now hides the card locally. Evidence: `evidence/stage5-needs-actions/`.
- **Computer screen.** Open `#computer` with `screen.image`; Take over / Give back; then hidden screen. Proof: jpeg, `driver` frames, signing cover + disabled Take over. Evidence: `evidence/stage5-computer-screen/`.
- **Vault / Account.** Dock to Vault and Account. Proof: exact not-built copy; no vault/account frames. Evidence: `evidence/stage5-vault-account/`.
- **Socket ignore.** Deliver bad frames; send a valid mission. Proof: socket stays open; reply still arrives. Evidence: `evidence/stage5-socket-ignore/`.

## Gotchas

- On `main-v2` the page is on **8787**, not 8788. Old doctor selectors (`#ready-badge`, `#conn-text`, `#key-overlay`) do not exist.
- Without `XAI_API_KEY`, talk still replies with the on-it fallback and plan stays null — enough for reply-before-plan, not for a live worker jpeg.
- Needs / signing-in may require a harness-injected `ViewState` when Browserbase never reaches waiting / password. Record that path in evidence; do not call a different claim a pass.
- Vault and Account must not produce any socket send.
