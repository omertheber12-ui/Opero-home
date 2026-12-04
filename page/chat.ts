import type { ViewState } from "../shared/types.js"
import { COPY } from "./copy.js"
import { composer } from "./composer.js"
import { icon } from "./icons.js"

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function chat(state: ViewState): string {
  const empty = state.thread.length === 0 && !state.plan
  const ambient = `<div class="ambient" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>`
  const header = `<header class="chat-header"><strong>Opero</strong><span class="live-mini"><i class="dot"></i>Live</span></header>`

  if (empty) {
    return `${ambient}<main class="screen-chat is-empty">
      ${header}
      <div class="empty-stage">
        <div class="chat-hero">
          <div class="agent-avatar opero-face" aria-hidden="true"></div>
          <h1>${escapeHtml(state.greeting)}.</h1>
          <p>${COPY.ask}</p>
        </div>
        <div class="prompt-stack">
          <button id="prompt-insurance" type="button" class="prompt-chip lg">${icon("shield")}<span>${COPY.promptInsurance}</span></button>
          <button id="prompt-ok" type="button" class="prompt-chip lg">${icon("check")}<span>${COPY.promptReview}</span></button>
          <button id="prompt-today" type="button" class="prompt-chip lg">${icon("clock")}<span>${COPY.promptToday}</span></button>
        </div>
      </div>
      ${composer({ placeholder: COPY.composerMission, tone: "light" })}
    </main>`
  }

  const thread = state.thread
    .map((line) =>
      line.role === "user"
        ? `<p class="bubble-user">${escapeHtml(line.text)}</p>`
        : `<div class="agent-row"><div class="agent-avatar opero-face sm" aria-hidden="true"></div><p class="agent-text">${escapeHtml(line.text)}</p></div>`,
    )
    .join("")

  const activity =
    state.activity && state.activity.length > 0
      ? `<div id="agent-activity" class="agent-activity">${state.activity
          .map((line) => `<div class="agent-activity-line">${escapeHtml(line)}</div>`)
          .join("")}</div>`
      : ""

  const mission = state.plan
    ? `<section id="working-card" class="mission-card lg">
        <p>${COPY.working} ${state.plan.current + 1} of ${state.plan.steps.length}</p>
        <ul>${state.plan.steps
          .map((step, index) => {
            const status = step.done ? "done" : index === state.plan!.current ? "current" : "todo"
            return `<li data-status="${status}">${escapeHtml(step.text)}</li>`
          })
          .join("")}</ul>
        <button id="now-watch" type="button">${COPY.watchMyScreen}</button>
      </section>`
    : ""

  const needs = state.needs
    ? `<section id="needs-card" class="approval-card lg">
        <p class="eyebrow">${COPY.needsEyebrow}</p>
        <h2>${escapeHtml(state.needs.title)}</h2>
        <p>${escapeHtml(state.needs.body)}</p>
        <div class="row">
          ${state.needs.actions.includes("approve") ? `<button id="needs-approve" type="button">${COPY.approve}</button>` : ""}
          ${state.needs.actions.includes("review") ? `<button id="needs-review" type="button">${COPY.review}</button>` : ""}
          ${state.needs.actions.includes("not-now") ? `<button id="needs-not-now" type="button">${COPY.notNow}</button>` : ""}
        </div>
      </section>`
    : ""

  const strip = state.now
    ? `<button id="status-strip" type="button" class="status-strip lg">${escapeHtml(state.now.line)} · step ${state.now.step} of ${state.now.total} <span>${COPY.watch}</span></button>`
    : ""

  return `${ambient}<main class="screen-chat is-running">
    ${header}
    <div class="thread">${thread}${activity}${mission}${needs}</div>
    ${strip}
    ${composer({ placeholder: COPY.composerReply, tone: "light" })}
  </main>`
}