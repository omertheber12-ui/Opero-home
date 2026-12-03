import type { ViewState } from "../shared/types.js"
import { COPY } from "./copy.js"

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function home(state: ViewState): string {
  const needs = state.needs
    ? `<section id="needs-card" class="needs-card lg">
        <p class="eyebrow"><span class="dot"></span>${COPY.needsEyebrow}</p>
        <h2>${escapeHtml(state.needs.title)}</h2>
        <p>${escapeHtml(state.needs.body)}</p>
        <div class="row">
          <button id="needs-review" type="button">${COPY.review}</button>
          <button id="needs-not-now" type="button">${COPY.notNow}</button>
        </div>
      </section>`
    : ""

  const now = state.now
    ? `<section id="now-card" class="now-card">
        <p class="eyebrow"><span class="dot"></span>${COPY.nowEyebrow}<span>Step ${state.now.step} of ${state.now.total}</span></p>
        <h2>${escapeHtml(state.now.line)}</h2>
        <p><bdi>${escapeHtml(state.now.site)}</bdi></p>
        <button id="now-watch" type="button" class="thumb" aria-label="${COPY.watch}">
          ${state.screen.hidden || !state.screen.image
            ? `<div class="thumb-stage"></div>`
            : `<img class="screen-jpeg" alt="" src="data:image/jpeg;base64,${state.screen.image}" />`}
          <span class="live-badge">${COPY.live}</span>
          <span class="watch-pill">${COPY.watch}</span>
        </button>
      </section>`
    : ""

  const today = `<section id="today" class="activity lg">
    <button id="today-toggle" type="button" aria-expanded="false">${COPY.activityToday} ${state.today.length}</button>
    <ul id="today-list" hidden>${state.today.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
    ${state.next ? `<p id="next-up">${COPY.nextUp} ${escapeHtml(state.next)}</p>` : ""}
  </section>`

  return `<div class="ambient" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>
  <main class="screen-home">
    <header class="home-header"><div class="wordmark" aria-label="Opero">PERO</div><span class="live-pill lg"><i class="dot"></i>${COPY.live}</span></header>
    <p class="greet">${escapeHtml(state.greeting)}</p>
    <h1 class="home-line">${escapeHtml(state.homeLine)}</h1>
    ${needs}${now}${today}
  </main>`
}