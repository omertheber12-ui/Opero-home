# Vercel house spike results (Task 0)

Date: 2026-11-30. Nothing was deployed. The Browserbase run was a live test. The Vercel facts come from docs pages (read 2026-11-30).

## 1. Browserbase reattach (live test)

Setup: `@browserbasehq/sdk` 2.29.0, `playwright-core` 1.65.1 (`chromium.connectOverCDP`). A fresh context was created, then a session with `keepAlive: true` and `context: {id, persist: true}`. No project id was set (`BROWSERBASE_PROJECT_ID` is absent from the env file; the API key alone was enough). The script lived outside git, and the session and context were cleaned up in `finally`.

| Step | Result |
|---|---|
| `sessions.create` | 922 ms, status RUNNING |
| First `connectOverCDP` | 1871 ms; 1 context, 1 page (`about:blank`) |
| `goto https://example.com`, then `browser.close()` | ok |
| `sessions.retrieve(id)` | status **RUNNING**, `connectUrl` present |
| Reconnect A (after the first `close()`) | 2423 ms; `contexts()[0].pages()[0].url()` = `https://example.com/` |
| `close()` again, then `retrieve` | status still **RUNNING** |
| Reconnect B, then drop the reference without `close()`, wait 3 s, `retrieve` | status **RUNNING**; connect 1924 ms; URL still example.com |
| Reconnect C (after B) | 1801 ms; URL still example.com |
| Cleanup | `REQUEST_RELEASE` ok; `contexts.delete` exists and did not throw |

Verdicts:
- **Reattach works: YES.** The same session id can be reconnected repeatedly, and the page state (URL) survives each disconnect. This holds for 3 reconnects in a row.
- **close() vs dropping the reference:** both keep the session alive. With `keepAlive: true`, `browser.close()` on a `connectOverCDP` browser only disconnects. It does not end the session; status stayed RUNNING. Dropping the reference showed no difference in the session status or in the state seen on the next connect. Use `close()` in the function, because it ends the websocket cleanly before the function freezes. A leaked CDP socket is not useful on Vercel.
- **Where connectUrl comes from on retrieve:** `sessions.retrieve(id)` returns `connectUrl` directly (also `seleniumRemoteUrl`, `signingKey`, `contextId`, `keepAlive`, `expiresAt`, `status`). The retrieved `connectUrl` is NOT identical to the string returned by `sessions.create`, but it works. So the queue message only needs the session id, and each round can call `retrieve` to get a fresh url. There is no need to store the connectUrl, which carries a signing key and is a secret.
- **Reconnect latency:** about 1.8 to 2.4 s per `connectOverCDP`, plus one `retrieve` call (not timed separately; it is a single REST call). The first connect (1.9 s) is no faster than a reconnect, so reattach costs about 2 s per round.

## 2. Vercel limits (from docs)

| Item | Finding | Source |
|---|---|---|
| Max `maxDuration`, Hobby, Fluid compute (on by default) | Default and max both **300 s**. Pro and Enterprise: 800 s max (1800 s beta). | https://vercel.com/docs/functions/configuring-functions/duration (table "Duration limits"), https://vercel.com/docs/functions/limitations |
| Function bundle size | **250 MB uncompressed** (Node), including layers. 5 GB "large functions" beta. Hobby memory max 2 GB / 1 vCPU. | https://vercel.com/docs/functions/limitations ("Bundle size limits") |
| Vercel Queues on Hobby | **Yes.** "Available in Beta on all plans". Hobby includes the first 1,000,000 operations. | https://vercel.com/docs/queues, https://vercel.com/docs/queues/pricing |
| Plain `api/*.ts` with no framework | **Yes.** Each file in root `api/` becomes a function. Either `export default { fetch(request: Request) }` or named exports such as `export function GET(request: Request)`. Vercel recommends one shared entry that routes by pathname. | https://vercel.com/docs/functions/runtimes/node-js |
| `maxDuration` for plain functions | Set `functions["api/x.ts"].maxDuration` in `vercel.json`, or `export const config = { maxDuration }` in the file. | duration page above |
| `@vercel/queue` `handleCallback` in a plain function | The docs show it only in Next.js App Router style (`export const POST = handleCallback(...)`). It returns a Web-standard `(Request) => Response` handler, so it should fit a plain `api/*.ts` named `POST` export. The docs do not state this for non-framework projects. There is also `QueueClient#handleNodeCallback(req, res)` for Node-style `(req, res)` handlers. The consumer is wired in `vercel.json` with `functions["api/queues/x.ts"].experimentalTriggers = [{type: "queue/v2beta", topic}]`. **Unverified until a real deploy.** | https://vercel.com/docs/queues/sdk |

Queue facts that matter for the design (https://vercel.com/docs/queues/pricing and https://vercel.com/docs/queues/sdk):
- Retention is 60 s to 7 days (default 24 h). `delaySeconds` is up to 7 days. Max message size is 100 MB.
- The SDK handler visibility timeout defaults to 300 s and auto-extends while the handler runs. The handler is acknowledged when it returns and retried when it throws.
- A `retry(error, metadata)` option returns `{afterSeconds}` or `{acknowledge: true}`. Retry delay is as configured for the first 32 attempts, then a forced backoff.
- Delivery is at-least-once, so handlers must be idempotent. `idempotencyKey` on `send` covers duplicate publishes (and bills 2x for that operation).
- Follow-up rounds can be scheduled with `send(topic, payload, {delaySeconds})`.

## 3. Verdicts

- **Reattach works:** YES (see section 1).
- **close() vs drop:** both leave the session RUNNING. Use `close()`.
- **connectUrl source:** `sessions.retrieve(sessionId).connectUrl`. Persist only the session id and context id.
- **Reconnect latency:** about 2 s per round.
- **maxDuration to use:** **300 s** on Hobby. This is also the default, so it can be set explicitly. Each round should stay well under that (budget about 2 s reconnect plus the model call plus the browser action). If Pro is ever used, 800 s is available.
- **Queues and plain functions:** Queues are available on Hobby (Beta). Plain `api/*.ts` functions with `GET`/`POST` Web exports are documented. `handleCallback` in a plain function is plausible but undocumented, so the first Preview deploy must confirm it.

## 4. Open risks

1. The queue round-trip is NOT tested here. It has to be checked on the first Preview deploy, covering three things: whether `experimentalTriggers` in `vercel.json` registers for a plain `api/` function, whether `handleCallback` works there, and whether `handleNodeCallback` is the fallback.
2. Queues is Beta, and `experimentalTriggers` / `queue/v2beta` are experimental names that may change. The queue-based design should keep the round runner behind a thin interface so the trigger can be swapped for plain HTTP self-calls.
3. At-least-once delivery means a round can run twice, or two rounds can run concurrently against the same session. Rounds need an idempotency or lease check, plus ordering guarantees per session. Limiting consumer-group concurrency to 1 may not be enough across retries.
4. A retried message after a handler throw gives a second connection to the same session while the first function may still be running (the visibility timeout is 5 min). Two CDP clients on one session can interleave actions.
5. Browserbase `keepAlive` sessions still have an `expiresAt` timeout and cost minutes while idle. The house must `REQUEST_RELEASE` at the end of a run and on abandonment. This test did not measure how long an idle disconnected session survives. Only about 10 s was exercised.
6. Reconnect cost is about 2 s per round, so a many-step run pays it every round. Batch several actions per round.
7. Bundle size: `playwright-core` is fine (no browsers are downloaded) and well under 250 MB, but this was not measured on the real bundle. The pre-existing `playwright` import in `src/computer/*` should be switched to `playwright-core`, or traced carefully.
8. Test coverage gaps: this used one region, no proxies, no captcha solving, and `persist: true` was not verified across sessions here. No `BROWSERBASE_PROJECT_ID` was set. The key alone worked.
