import { appendFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { isBotChallenge } from "./computer.js"
import {
  ARTICLE_SLUG_MIN_HYPHENS,
  BLANK_URL,
  BUDGET_MAX,
  BUDGET_MIN,
  BUDGET_PER_STEP,
  CHROME_URL_PREFIX,
  LIST_PAGE_MAX_SEGMENTS,
  RECENT_RESULTS,
  RECOVERY_LIMIT,
  STALL_ACTIONS,
  STRATEGY_LIMIT,
  WRONG_ACCOUNT_TEMPLATE,
} from "./config.js"
import { transcript } from "./vault.js"

export type Level = 1 | 2
export type Language = "en" | "he"
export type StepStatus = "pending" | "waiting" | "running" | "done" | "skipped"
export type MissionStatus = "planning" | "running" | "waiting_on_user" | "done" | "blocked" | "aborted"
export type Outcome = "read" | "navigate" | "transact"

export type Step = {
  id: string
  text: string
  site: string
  doneWhen: string
  commit: boolean
  status: StepStatus
  pause: boolean
  userPause: boolean
}

export type Approval = {
  fingerprint: string
  status: "pending" | "granted"
}

export type CommitRecord = {
  fingerprint: string
  outcome: "started" | "applied" | "unknown"
}

export type Mission = {
  id: string
  request: string
  end: string
  status: MissionStatus
  steps: Step[]
  level: Level
  submits: number
  failedDetails: string[]
  question: string | null
  questionReason: AskReason | null
  outcome: Outcome
  approval: Approval | null
  lastCommit: CommitRecord | null
  budget: number
  modelCalls: number
  startedAt: number
  recoveryAttempts: number
  stagnantActions: number
  strategyId: string
}

export type AskReason =
  | "secret"
  | "code"
  | "fact"
  | "commit"
  | "verify"
  | "wrong_detail"
  | "wrong_account"
  | "machine"

export type PageControl = {
  ref: number
  role: string
  name: string
}

export type AgentAction =
  | { type: "stagehand_act"; instruction: string; commit?: boolean }
  | { type: "stagehand_extract"; instruction: string }
  | { type: "stagehand_observe"; instruction?: string }
  | { type: "fill_detail"; description: string }
  | { type: "request_review"; reason: string }
  | { type: "ask"; question: string; reason: AskReason }
  | { type: "done"; evidence: string }

export type House = {
  id: string
  language: Language
  level: Level
  profileDir: string
  vaultPath: string
}

export type Verdict =
  | { type: "approve" }
  | { type: "replace"; action: AgentAction }
  | { type: "ask"; question: string; reason: AskReason }
  | { type: "replan"; steps: Step[] }
  | { type: "stop"; question: string }

const STRONG_LINE = 24
const RECOVERED_CORE = 35
const SINGLE_QUOTE = 40
const HEADLINE_MIN = 28
const HEADLINE_MAX = 220
const HEADLINE_CAP = 6

/** Sites such as Reuters hide these between words; they are invisible on the page. */
const ZERO_WIDTH = /[\u200b-\u200d\u2060\ufeff]/g

export function normalizeText(value: string): string {
  return value.replace(ZERO_WIDTH, "").replace(/\s+/g, " ").trim().toLowerCase()
}

const STOPWORDS = new Set(
  "about after again against among because before being between could does doing during each from have having into just latest like make more most news only other over please same should some such than that their them then there these they this those through under until very want what when where which while with would your find show tell give bring fetch open page site http https www".split(
    " ",
  ),
)

/** True when every substantial line of evidence appears on the page (strict). */
export function evidenceOnPage(pageText: string, evidence: string): boolean {
  const page = normalizeText(pageText)
  const lines = evidence
    .split("\n")
    .map((line) => normalizeText(line))
    .filter((line) => line.length >= 8)
  if (lines.length === 0) {
    const single = normalizeText(evidence)
    return single.length > 0 && page.includes(single)
  }
  return lines.every((line) => page.includes(line))
}

/**
 * Keep only evidence that can be grounded on the page.
 * Uses exact lines first, then recovers page lines that contain a long chunk of the model's line.
 */
export function quotedEvidence(pageText: string, evidence: string): string | null {
  const page = normalizeText(pageText)
  const pageLines = pageText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length >= 24)

  const rawLines = evidence
    .split("\n")
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter((line) => line.length >= 12)

  const recovered: string[] = []
  for (const line of rawLines) {
    const norm = normalizeText(line)
    if (page.includes(norm)) {
      recovered.push(line)
      continue
    }
    const core = norm.replace(
      /^(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(tember)?|oct(ober)?|nov(ember)?|dec(ember)?)\s+\d{1,2},?\s+\d{4}\s*[—\-–:]\s*/i,
      "",
    )
    const fromPage = findPageLineFor(pageLines, core.length >= RECOVERED_CORE ? core : norm)
    if (fromPage) recovered.push(fromPage)
  }

  const unique = [...new Set(recovered)]
  const strong = unique.filter((line) => line.length >= STRONG_LINE || /\d/.test(line))
  if (strong.length > 0) return strong.slice(0, HEADLINE_CAP).join("\n")
  if (unique.length >= 2) return unique.slice(0, HEADLINE_CAP).join("\n")
  if (unique.length === 1 && unique[0]!.length >= SINGLE_QUOTE) return unique[0]!

  const single = evidence.trim()
  if (single.length >= SINGLE_QUOTE && page.includes(normalizeText(single))) return single
  return null
}

/** Significant words from the mission request used to match page lines. */
export function requestKeywords(request: string): string[] {
  const words = normalizeText(request)
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
  const out: string[] = []
  for (const word of words) {
    if (word.length < 4) continue
    if (STOPWORDS.has(word)) continue
    if (!out.includes(word)) out.push(word)
  }
  return out
}

/**
 * Pull visible page lines that match words from the mission — used when the model paraphrases.
 * A line must hit at least two keywords, or one rare proper-noun-sized token (≥ 5 chars).
 */
export function topicLinesFromPage(pageText: string, request: string): string | null {
  const want = requestKeywords(request)
  if (want.length === 0) return null

  const rare = want.filter((word) => word.length >= 5)
  const lines = pageText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => {
      if (line.length < HEADLINE_MIN || line.length > HEADLINE_MAX) return false
      const n = normalizeText(line)
      if (n.startsWith("skip to") || n.includes("cookie") || n.includes("subscribe")) return false
      const hits = want.filter((key) => n.includes(key))
      if (hits.length >= 2) return true
      return rare.some((key) => n.includes(key))
    })

  const unique = [...new Set(lines)].slice(0, HEADLINE_CAP)
  if (unique.length >= 2) return unique.join("\n")
  if (unique.length === 1 && unique[0]!.length >= SINGLE_QUOTE) return unique[0]!
  return null
}

export function visibleEvidence(pageText: string, end: string, doneWhen: string): string | null {
  for (const marker of [end, doneWhen]) {
    const value = marker.trim()
    if (value && evidenceOnPage(pageText, value)) return value
  }
  return null
}

/** The model's answer when it is exactly one whole line of the page, however short. */
function wholePageLine(pageText: string, evidence: string): string | null {
  const want = normalizeText(evidence)
  if (!want) return null
  const hit = pageText.split("\n").some((line) => normalizeText(line) === want)
  return hit ? evidence.trim() : null
}

/** Prefer quoted model lines, else topic lines from the mission request. */
export function groundedEvidence(pageText: string, evidence: string, request: string): string | null {
  return (
    quotedEvidence(pageText, evidence) ??
    wholePageLine(pageText, evidence) ??
    topicLinesFromPage(pageText, request) ??
    (evidenceOnPage(pageText, evidence) ? evidence.trim() : null)
  )
}

function findPageLineFor(pageLines: string[], needle: string): string | null {
  if (needle.length < 28) return null
  for (const pl of pageLines) {
    const pn = normalizeText(pl)
    if (pn.includes(needle)) return pl
  }
  for (let len = Math.min(needle.length, 90); len >= 36; len -= 6) {
    for (let i = 0; i + len <= needle.length; i += 8) {
      const chunk = needle.slice(i, i + len)
      for (const pl of pageLines) {
        if (normalizeText(pl).includes(chunk)) return pl
      }
    }
  }
  return null
}

const OUTCOME_RANK: Record<Outcome, number> = { read: 0, navigate: 1, transact: 2 }

const TRANSACT_WORDS =
  /\b(pay|payment|buy|purchase|order|book|booking|delete|send|subscribe|transfer|checkout|refund)\b/i

const CONFIRM_LABEL =
  /\b(confirmation|confirmed|order\s*(id|number|#)|reference(\s*(id|number|#))?|booking(\s*(id|number|#))?|receipt|transaction\s*(id|number|#)|invoice)\b/i

export function parseOutcome(value: unknown): Outcome {
  if (value === "navigate" || value === "transact" || value === "read") return value
  return "read"
}

/** Only raise severity: read < navigate < transact. */
export function raiseOutcome(current: Outcome, next: Outcome): Outcome {
  return OUTCOME_RANK[next] > OUTCOME_RANK[current] ? next : current
}

export function inferOutcome(request: string, steps: Step[], proposed: Outcome = "read"): Outcome {
  let outcome = proposed
  if (TRANSACT_WORDS.test(request)) outcome = raiseOutcome(outcome, "transact")
  for (const step of steps) {
    if (TRANSACT_WORDS.test(`${step.text} ${step.doneWhen}`)) outcome = raiseOutcome(outcome, "transact")
  }
  return outcome
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase()
  } catch {
    return ""
  }
}

export function siteHost(site: string): string {
  const withScheme = /^https?:\/\//i.test(site) ? site : `https://${site}`
  return hostOf(withScheme)
}

export function hostsMatch(pageUrl: string, site: string): boolean {
  const page = hostOf(pageUrl)
  const want = siteHost(site)
  if (!page || !want) return false
  return page === want || page.endsWith(`.${want}`) || want.endsWith(`.${page}`)
}

/** A confirmation label plus a token that contains a digit. */
export function transactProof(pageText: string): string | null {
  if (!CONFIRM_LABEL.test(pageText)) return null
  const lines = pageText
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length >= 8 && /\d/.test(line) && CONFIRM_LABEL.test(line))
  if (lines[0]) return lines[0]
  const digitToken = pageText.match(
    /\b(?:order|confirmation|reference|booking|receipt|transaction|invoice)[^\n\d]{0,40}([A-Z0-9-]{4,}\d[A-Z0-9-]*)\b/i,
  )
  if (digitToken?.[0]) return digitToken[0].trim()
  const anyDigitLine = pageText
    .split("\n")
    .map((line) => line.trim())
    .find((line) => CONFIRM_LABEL.test(line) && /\d/.test(line))
  return anyDigitLine ?? null
}

export type CompletionCheck = {
  ok: boolean
  evidence: string | null
  reason: "ok" | "ungrounded" | "wrong_host" | "missing_transact_proof"
}

export function checkCompletion(input: {
  mission: Mission
  pageText: string
  url: string
  evidence: string
  step: Step | undefined
}): CompletionCheck {
  const { mission, pageText, url, evidence, step } = input
  const grounded = groundedEvidence(pageText, evidence, mission.request)

  if (mission.outcome === "transact") {
    const proof = transactProof(pageText)
    if (!proof) return { ok: false, evidence: null, reason: "missing_transact_proof" }
    return { ok: true, evidence: proof, reason: "ok" }
  }

  if (!grounded) return { ok: false, evidence: null, reason: "ungrounded" }

  if (mission.outcome === "navigate") {
    const site = step?.site ?? ""
    const onHost = !site || hostsMatch(url, site)
    const doneWhenOk = Boolean(step?.doneWhen.trim() && evidenceOnPage(pageText, step.doneWhen))
    if (!onHost) return { ok: false, evidence: null, reason: "wrong_host" }
    if (!doneWhenOk && !evidenceOnPage(pageText, grounded)) {
      return { ok: false, evidence: null, reason: "ungrounded" }
    }
  }

  return { ok: true, evidence: grounded, reason: "ok" }
}

export function mayAutoFinish(outcome: Outcome): boolean {
  return outcome === "read" || outcome === "navigate"
}

export const GRACE_MS = 10 * 60 * 1000

export function graceDeadline(lastActivityMs: number): number {
  return lastActivityMs + GRACE_MS
}

export function graceOpen(nowMs: number, lastActivityMs: number): boolean {
  return nowMs < graceDeadline(lastActivityMs)
}

export { STALL_ACTIONS, STRATEGY_LIMIT, RECOVERY_LIMIT }

export function missionBudget(stepCount: number): number {
  return Math.min(BUDGET_MAX, Math.max(BUDGET_MIN, stepCount * BUDGET_PER_STEP))
}

export function controlSignature(controls: PageControl[]): string {
  return controls
    .map((control) => `${control.role}:${control.name}`)
    .sort()
    .join("|")
}

export function madeProgress(input: {
  beforeUrl: string
  afterUrl: string
  stepBecameDone: boolean
  beforeControls: string
  afterControls: string
}): boolean {
  if (input.stepBecameDone) return true
  if (pathOf(input.beforeUrl) !== pathOf(input.afterUrl)) return true
  if (input.beforeControls !== input.afterControls && input.afterControls !== "") return true
  return false
}

function pathOf(url: string): string {
  try {
    const parsed = new URL(url)
    return `${parsed.hostname}${parsed.pathname}`.toLowerCase()
  } catch {
    return url.toLowerCase()
  }
}

const CONSEQUENTIAL_NAME =
  /\b(submit|pay|payment|purchase|buy|place order|delete|remove|send|sign in|log in|login|sign up|signup|confirm order|checkout)\b/i

const YES = /^(yes|y|continue|approve|ok|okay|כן|אישור|המשך)\.?$/i
const NO = /^(no|n|stop|cancel|don't|do not|לא|בטל)\.?$/i

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi

export function consequential(
  action: AgentAction,
  controlName: string,
  _outcome: Outcome,
  _step: Step | undefined,
): boolean {
  switch (action.type) {
    case "stagehand_act":
      if (action.commit) return true
      if (CONSEQUENTIAL_NAME.test(action.instruction)) return true
      if (CONSEQUENTIAL_NAME.test(controlName)) return true
      return false
    case "stagehand_extract":
    case "stagehand_observe":
    case "fill_detail":
    case "request_review":
    case "ask":
    case "done":
      return false
    default: {
      const _exhaustive: never = action
      return _exhaustive
    }
  }
}

export function pauseBlocks(mission: Mission): boolean {
  const step = mission.steps.find((item) => item.status !== "done")
  return Boolean(step && (step.pause || step.userPause))
}

export function actionFingerprint(url: string, action: AgentAction, controlName: string): string {
  switch (action.type) {
    case "stagehand_act":
      return JSON.stringify({
        type: "stagehand_act",
        url,
        instruction: action.instruction,
        commit: action.commit === true,
        controlName,
      })
    case "stagehand_extract":
      return JSON.stringify({ type: "stagehand_extract", url, instruction: action.instruction, controlName })
    case "stagehand_observe":
      return JSON.stringify({
        type: "stagehand_observe",
        url,
        instruction: action.instruction ?? "",
        controlName,
      })
    case "fill_detail":
      return JSON.stringify({ type: "fill_detail", url, description: action.description, controlName })
    case "request_review":
    case "ask":
    case "done":
      return JSON.stringify({ type: action.type, url, controlName })
    default: {
      const _exhaustive: never = action
      return _exhaustive
    }
  }
}

export function parseApprovalReply(text: string): "yes" | "no" | "guidance" {
  const trimmed = text.trim()
  if (YES.test(trimmed)) return "yes"
  if (NO.test(trimmed)) return "no"
  return "guidance"
}

export type PolicyDecision =
  | { kind: "run" }
  | { kind: "ask_commit"; fingerprint: string }
  | { kind: "ask_pause" }
  | { kind: "ask_unknown" }
  | { kind: "ask_wrong_account"; question: string }
  | { kind: "ask_failed_detail" }

export function decidePolicy(input: {
  mission: Mission
  action: AgentAction
  url: string
  controlName: string
  pageText: string
}): PolicyDecision {
  const { mission, action, url, controlName, pageText } = input
  const step = mission.steps.find((item) => item.status !== "done")

  switch (action.type) {
    case "ask":
    case "done":
    case "request_review":
    case "stagehand_extract":
    case "stagehand_observe":
      return { kind: "run" }
    case "fill_detail":
      return mission.failedDetails.includes(action.description) ? { kind: "ask_failed_detail" } : { kind: "run" }
    case "stagehand_act":
      break
    default: {
      const _exhaustive: never = action
      return _exhaustive
    }
  }

  if (pauseBlocks(mission)) return { kind: "ask_pause" }

  const account = wrongAccount(mission.request, pageText)
  if (account) return { kind: "ask_wrong_account", question: account }

  const isCommit = consequential(action, controlName, mission.outcome, step)
  if (!isCommit) return { kind: "run" }

  if (mission.lastCommit?.outcome === "unknown" || mission.lastCommit?.outcome === "applied") {
    return { kind: "ask_unknown" }
  }

  const fingerprint = actionFingerprint(url, action, controlName)

  if (mission.approval?.status === "granted" && mission.approval.fingerprint === fingerprint) {
    return { kind: "run" }
  }

  if (mission.submits >= 1) return { kind: "ask_commit", fingerprint }
  if (mission.level === 1) return { kind: "ask_commit", fingerprint }
  if (step && (step.pause || step.userPause)) return { kind: "ask_pause" }

  return { kind: "run" }
}

export function wrongAccount(request: string, pageText: string): string | null {
  const wanted = request.match(EMAIL)?.map((value) => value.toLowerCase()) ?? []
  if (wanted.length === 0) return null
  const onPage = pageText.match(EMAIL)?.map((value) => value.toLowerCase()) ?? []
  if (onPage.length === 0) return null
  const match = wanted.some((email) => onPage.includes(email))
  if (match) return null
  return WRONG_ACCOUNT_TEMPLATE(wanted[0]!)
}

export function grantApproval(mission: Mission, reply: string): Mission {
  if (!mission.approval || mission.approval.status !== "pending") return mission
  const verdict = parseApprovalReply(reply)
  if (verdict === "yes") {
    return { ...mission, approval: { ...mission.approval, status: "granted" } }
  }
  if (verdict === "no") {
    return { ...mission, approval: null }
  }
  return mission
}

export function consumeApproval(mission: Mission, fingerprint: string): Mission {
  if (mission.approval?.status === "granted" && mission.approval.fingerprint === fingerprint) {
    return { ...mission, approval: null }
  }
  return mission
}

export function markCommitStarted(mission: Mission, fingerprint: string): Mission {
  return {
    ...mission,
    submits: mission.submits + 1,
    approval: null,
    lastCommit: { fingerprint, outcome: "started" },
  }
}

export function markCommitApplied(mission: Mission): Mission {
  if (!mission.lastCommit || mission.lastCommit.outcome !== "started") return mission
  return { ...mission, lastCommit: { ...mission.lastCommit, outcome: "applied" } }
}

export function markCommitUnknown(mission: Mission): Mission {
  if (!mission.lastCommit) return mission
  return { ...mission, lastCommit: { ...mission.lastCommit, outcome: "unknown" } }
}

export function blankMission(id: string, request: string, level: Level, startedAt = Date.now()): Mission {
  return {
    id,
    request,
    end: "",
    status: "planning",
    steps: [],
    level,
    submits: 0,
    failedDetails: [],
    question: null,
    questionReason: null,
    outcome: "read",
    approval: null,
    lastCommit: null,
    budget: BUDGET_MIN,
    modelCalls: 0,
    startedAt,
    recoveryAttempts: 0,
    stagnantActions: 0,
    strategyId: "s0",
  }
}

export function canStart(active: Mission | null): boolean {
  return (
    active === null ||
    active.status === "done" ||
    active.status === "blocked" ||
    active.status === "aborted"
  )
}

export function isLiveMission(active: Mission | null): boolean {
  return (
    active !== null &&
    (active.status === "planning" ||
      active.status === "running" ||
      active.status === "waiting_on_user")
  )
}

export function withAborted(mission: Mission): Mission {
  return {
    ...mission,
    status: "aborted",
    question: null,
    questionReason: null,
  }
}

export function withPlan(mission: Mission, end: string, steps: Step[], outcome?: Outcome): Mission {
  if (mission.end !== "" && end !== mission.end) return mission
  const kept = new Map(mission.steps.map((step) => [step.id, step]))
  const nextOutcome = outcome ?? mission.outcome
  return {
    ...mission,
    end: mission.end === "" ? end : mission.end,
    status: "running",
    outcome: nextOutcome,
    budget: missionBudget(steps.length),
    steps: steps.map((step) => {
      const previous = kept.get(step.id)
      return previous?.userPause ? { ...step, pause: true, userPause: true } : step
    }),
  }
}

export function userEditsEnd(mission: Mission, end: string): Mission {
  return { ...mission, end }
}

/** Commit and pause decisions live in policy. This keeps the old gate shape for callers. */
export function gate(
  mission: Mission,
  action: AgentAction,
  controlName = "",
  url = "",
  pageText = "",
): "run" | "ask" {
  const decision = decidePolicy({ mission, action, url, controlName, pageText })
  return decision.kind === "run" ? "run" : "ask"
}

export function stepsAreClear(steps: Step[]): boolean {
  return steps.length > 0 && steps.every((step) => step.site.trim() !== "" && step.text.trim() !== "" && step.doneWhen.trim() !== "")
}

const WRONG_DETAIL = /wrong password|incorrect password|invalid card|card was declined|account (locked|disabled)/i
const HUMAN_PROOF = /passkey|authenticator|sign in with google|approve in (your|the) app|magic link/i

export function forceAsk(pageText: string, action: AgentAction, secrets: string[]): AskReason | null {
  switch (action.type) {
    case "stagehand_act":
      if (secrets.some((secret) => secret.length > 0 && action.instruction.includes(secret))) return "secret"
      if (action.commit && HUMAN_PROOF.test(pageText)) return "code"
      return null
    case "fill_detail":
      return WRONG_DETAIL.test(pageText) ? "wrong_detail" : null
    case "stagehand_extract":
    case "stagehand_observe":
    case "request_review":
    case "ask":
    case "done":
      return null
    default: {
      const _exhaustive: never = action
      return _exhaustive
    }
  }
}

const SITE_ERROR = /\b(404|page not found|access denied|something went wrong|server error|503)\b/i

export function isSiteErrorPage(pageText: string): boolean {
  return SITE_ERROR.test(pageText)
}

/** Planner review for stuck repeats, stalls, contradictions, an explicit request, or a done that may be early. */
export function needsPlannerReview(input: {
  action: AgentAction
  url: string
  previousUrl: string
  previousAction: AgentAction | null
  stagnantActions?: number
  pageText?: string
  step?: Step
  /** Plan steps not yet marked done, the current one included. */
  openSteps?: number
}): boolean {
  const { action, url, previousUrl, previousAction } = input
  if (action.type === "request_review") return true
  if (action.type === "done" && (input.openSteps ?? 0) >= 2) return true
  if (action.type === "done" && isListOrHomePage(url)) return true
  if ((input.stagnantActions ?? 0) >= STALL_ACTIONS) return true
  if (pageContradictsPlan(url, input.pageText ?? "", input.step)) return true
  if (previousAction && previousUrl === url && sameAction(previousAction, action)) return true
  return false
}

/** A site's home page or a shallow section page such as /markets/, not an opened article. */
export function isListOrHomePage(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false
  const segments = parsed.pathname.split("/").filter(Boolean)
  if (segments.length > LIST_PAGE_MAX_SEGMENTS) return false
  const last = segments.at(-1) ?? ""
  return last.split("-").length - 1 < ARTICLE_SLUG_MIN_HYPHENS
}

/** The whole plan as numbered lines, so a model sees the steps after the current one. */
export function planOutline(steps: Step[]): string {
  return steps
    .map((step, index) => `${index + 1}. [${step.status}] ${step.text} (site: ${step.site}; done when: ${step.doneWhen})`)
    .join("\n")
}

export function pageContradictsPlan(url: string, pageText: string, step: Step | undefined): boolean {
  if (!step) return false
  if (!url || url === BLANK_URL || url.startsWith(CHROME_URL_PREFIX)) return false
  if (isBotChallenge(url, pageText)) return false
  if (isSiteErrorPage(pageText)) return true
  const page = hostOf(url)
  const want = siteHost(step.site)
  if (!page || !want) return false
  if (page === want || page.endsWith(`.${want}`) || want.endsWith(`.${page}`)) return false
  // Only treat a host mismatch as a contradiction when the site looks like a real host.
  if (!want.includes(".")) return false
  return true
}

function sameAction(left: AgentAction, right: AgentAction): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

export type RecentResult = {
  action: AgentAction
  result: string
}

export type RescuePacket = {
  url: string
  step: Step | undefined
  recent: RecentResult[]
  failure: string
  remainingBudget: number
  recoveryAttempts: number
  elapsedMs: number
  screenshot?: Buffer
}

const SAFETY_REASONS: AskReason[] = [
  "secret",
  "code",
  "wrong_detail",
  "wrong_account",
  "commit",
]

export function isSafetyStop(reason: AskReason | null | undefined): boolean {
  return Boolean(reason && SAFETY_REASONS.includes(reason))
}

export function shouldRescue(input: {
  reason: "goto_failed" | "strategy_limit" | "budget_exhausted" | "action_errors"
  askReason?: AskReason | null
  driver: "agent" | "user"
  pause: boolean
}): boolean {
  if (input.driver === "user") return false
  if (input.pause) return false
  if (isSafetyStop(input.askReason)) return false
  return true
}

export function buildRescuePacket(input: {
  mission: Mission
  url: string
  recent: RecentResult[]
  failure: string
  screenshot?: Buffer
  nowMs: number
}): RescuePacket {
  const step = input.mission.steps.find((item) => item.status !== "done")
  const elapsedMs = Math.max(0, input.nowMs - (input.mission.startedAt || input.nowMs))
  return {
    url: input.url,
    step,
    recent: input.recent.slice(-RECENT_RESULTS),
    failure: input.failure,
    remainingBudget: Math.max(0, input.mission.budget - input.mission.modelCalls),
    recoveryAttempts: input.mission.recoveryAttempts,
    elapsedMs,
    screenshot: input.screenshot,
  }
}

export type TraceEvent = {
  at: number
  missionId: string
  kind: "plan" | "action" | "verdict" | "gate" | "apply" | "completion" | "ask" | "rescue" | "progress"
  class?: "site" | "reasoning"
  detail: Record<string, unknown>
}

/** Site is a navigation error, a machine or code ask, or a site error page. Reasoning is a stall, any other ask, or a rescue stop. */
export function failureClass(
  kind: TraceEvent["kind"],
  detail: Record<string, unknown>,
): "site" | "reasoning" | null {
  if (kind === "ask") {
    const reason = String(detail.reason ?? "")
    return reason === "machine" || reason === "code" ? "site" : "reasoning"
  }
  if (kind === "rescue") {
    if (detail.reason === "goto_failed" || detail.siteError === true) return "site"
    return "reasoning"
  }
  if (kind === "progress" && detail.progress === false && detail.siteError === true) return "site"
  return null
}

export type TraceWriter = {
  append(event: TraceEvent, secrets?: string[]): Promise<void>
}

export function createTraceWriter(dataDir: string): TraceWriter {
  return {
    async append(event, secrets = []) {
      const dir = join(dataDir, "traces")
      await mkdir(dir, { recursive: true })
      const failure = failureClass(event.kind, event.detail)
      const safe = {
        ...event,
        ...(failure ? { class: failure } : {}),
        detail: redactDetail(event.detail, secrets),
      }
      await appendFile(join(dir, `${event.missionId}.jsonl`), `${JSON.stringify(safe)}\n`)
    },
  }
}

export function redactDetail(detail: Record<string, unknown>, secrets: string[]): Record<string, unknown> {
  const raw = JSON.stringify(detail)
  const cleaned = transcript([raw], secrets)
  try {
    return JSON.parse(cleaned) as Record<string, unknown>
  } catch {
    return { redacted: cleaned }
  }
}

export function summarizeTrace(lines: TraceEvent[]): {
  actions: number
  asks: number
  completions: number
  rescues: number
  modelHints: number
} {
  return {
    actions: lines.filter((line) => line.kind === "action" || line.kind === "apply").length,
    asks: lines.filter((line) => line.kind === "ask").length,
    completions: lines.filter((line) => line.kind === "completion").length,
    rescues: lines.filter((line) => line.kind === "rescue").length,
    modelHints: lines.filter((line) => line.kind === "verdict" || line.kind === "plan").length,
  }
}

export type FailureKind = "site" | "reasoning"

export type MissionMetrics = {
  completed: boolean
  userInterventions: number
  recoverySuccesses: number
  actions: number
  latencyHints: number
  modelCalls: number
  failures: Array<{ kind: FailureKind; detail: string }>
}

export function metricsFromTrace(lines: TraceEvent[]): MissionMetrics {
  const failures: MissionMetrics["failures"] = []
  let recoverySuccesses = 0
  let completed = false
  let modelCalls = 0

  for (const line of lines) {
    if (line.kind === "completion") completed = true
    if (line.kind === "plan" || line.kind === "verdict" || line.kind === "action") modelCalls += 1
    if (line.kind === "rescue" && line.detail.replan) recoverySuccesses += 1
    if (line.kind === "ask") {
      const reason = String(line.detail.reason ?? "")
      if (reason === "machine" || reason === "code") {
        failures.push({ kind: "site", detail: String(line.detail.question ?? reason) })
      } else {
        failures.push({ kind: "reasoning", detail: String(line.detail.question ?? reason) })
      }
    }
    if (line.kind === "rescue" && line.detail.unavailable) {
      failures.push({ kind: "reasoning", detail: "rescue_unavailable" })
    }
    if (line.kind === "progress" && line.detail.progress === false && line.detail.siteError) {
      failures.push({ kind: "site", detail: "site_error_page" })
    }
  }

  return {
    completed,
    userInterventions: lines.filter((line) => line.kind === "ask").length,
    recoverySuccesses,
    actions: lines.filter((line) => line.kind === "apply").length,
    latencyHints: lines.length > 1 ? lines[lines.length - 1]!.at - lines[0]!.at : 0,
    modelCalls,
    failures,
  }
}

const ASK_REASONS = ["secret", "code", "fact", "commit", "verify", "wrong_detail", "wrong_account", "machine"] as const

function isAskReason(value: unknown): value is AskReason {
  return typeof value === "string" && (ASK_REASONS as readonly string[]).includes(value)
}

function asActionRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

export function parseAgentAction(value: unknown): AgentAction {
  const record = asActionRecord(value)
  if (record.type === "stagehand_act" && typeof record.instruction === "string") {
    if (record.commit !== undefined && typeof record.commit !== "boolean") throw new Error("Invalid stagehand_act")
    if (typeof record.commit === "boolean") {
      return { type: "stagehand_act", instruction: record.instruction, commit: record.commit }
    }
    return { type: "stagehand_act", instruction: record.instruction }
  }
  if (record.type === "stagehand_extract" && typeof record.instruction === "string") {
    return { type: "stagehand_extract", instruction: record.instruction }
  }
  if (record.type === "stagehand_observe") {
    if (record.instruction === undefined) return { type: "stagehand_observe" }
    if (typeof record.instruction !== "string") throw new Error("Invalid stagehand_observe")
    return { type: "stagehand_observe", instruction: record.instruction }
  }
  if (record.type === "fill_detail" && typeof record.description === "string") {
    return { type: "fill_detail", description: record.description }
  }
  if (record.type === "request_review" && typeof record.reason === "string") {
    return { type: "request_review", reason: record.reason }
  }
  if (record.type === "done" && typeof record.evidence === "string") {
    return { type: "done", evidence: record.evidence }
  }
  if (record.type === "ask" && typeof record.question === "string") {
    const reason = record.reason === undefined ? "fact" : record.reason
    if (!isAskReason(reason)) throw new Error("Invalid ask")
    return { type: "ask", question: record.question, reason }
  }
  throw new Error(`Unknown action: ${String(record.type ?? "invalid")}`)
}
