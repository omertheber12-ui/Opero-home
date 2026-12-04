import type { ViewState } from "../shared/types.js"
import { COPY } from "./copy.js"
import { icon, operoMark } from "./icons.js"
import { liveStreamFrame, screenIsLive } from "./screen-live.js"

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

function nowProgress(step: number, total: number): string {
  const segments = Array.from({ length: total }, (_, index) => {
    const done = index < step
    return `<i class="now-seg${done ? " is-done" : ""}" aria-hidden="true"></i>`
  }).join("")
  return `<div class="now-progress" role="progressbar" aria-valuenow="${step}" aria-valuemin="1" aria-valuemax="${total}">${segments}</div>`
}

export function home(state: ViewState): string {
  const needs = state.needs
    ? `<section id="needs-card" class="needs-card needs-glow lg">
        <p class="eyebrow"><span class="dot pulse"></span>${COPY.needsEyebrow}</p>
        <h2>${escapeHtml(state.needs.title)}</h2>
        <p>${escapeHtml(state.needs.body)}</p>
        <div class="row">
          <button id="needs-review" type="button">${COPY.review}</button>
          <button id="needs-not-now" type="button">${COPY.notNow}</button>
        </div>
      </section>`
    : ""

  const live = screenIsLive(state.screen)
  const thumbBody = live && state.screen.liveUrl
    ? liveStreamFrame(state.screen.liveUrl, "live-stream thumb-stream")
    : `<div class="thumb-stage"></div>`
  const thumbLive = live
    ? `<span class="live-badge"><i class="dot pulse"></i>${COPY.live}</span>`
    : `<span class="live-badge is-offline"><i class="dot"></i>${COPY.offline}</span>`

  const now = state.now
    ? `<section id="now-card" class="now-card">
        <p class="eyebrow"><span class="dot pulse mint-light"></span>${COPY.nowEyebrow}<span>Step ${state.now.step} of ${state.now.total}</span></p>
        <h2>${escapeHtml(state.now.line)}</h2>
        <p><bdi>${escapeHtml(state.now.site)}</bdi></p>
        ${nowProgress(state.now.step, state.now.total)}
        <div class="thumb">
          ${thumbBody}
          <button id="now-watch" type="button" class="thumb-hit" aria-label="${COPY.watch}"></button>
          ${thumbLive}
          <span class="watch-pill">${COPY.watch}</span>
        </div>
      </section>`
    : ""

  const today = `<section id="today" class="activity lg">
    <button id="today-toggle" type="button" class="activity-row" aria-expanded="false">
      <span class="activity-tile" aria-hidden="true">${icon("list-check")}</span>
      <span class="activity-label">${COPY.activityToday}</span>
      <span class="activity-count">${state.today.length}</span>
      <span class="activity-chevron" aria-hidden="true">${icon("chevron")}</span>
    </button>
    <ul id="today-list" hidden>${state.today.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
    ${state.next
      ? `<div class="activity-row activity-next" aria-labelledby="next-up-label">
      <span class="activity-tile" aria-hidden="true">${icon("calendar")}</span>
      <span class="activity-next-copy">
        <span id="next-up-label" class="activity-next-eyebrow">${COPY.nextUp}</span>
        <span id="next-up">${escapeHtml(state.next)}</span>
      </span>
    </div>`
      : ""}
  </section>`

  return `<div class="ambient" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>
  <main class="screen-home">
    <header class="home-header">
      <div class="wordmark" dir="ltr" aria-label="Opero">${operoMark(28)}<span class="pero">PERO</span></div>
      ${live
        ? `<span class="live-pill lg"><i class="dot pulse"></i>${COPY.live}</span>`
        : `<span class="live-pill lg is-offline"><i class="dot"></i>${COPY.offline}</span>`}
    </header>
    <p class="greet">${escapeHtml(state.greeting)}</p>
    <h1 class="home-line">${escapeHtml(state.homeLine)}</h1>
    ${needs}${now}${today}
  </main>`
}