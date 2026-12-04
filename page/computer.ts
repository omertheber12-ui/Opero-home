import type { ViewState } from "../shared/types.js"
import { COPY } from "./copy.js"
import { composer } from "./composer.js"
import { icon } from "./icons.js"
import { liveStreamFrame, screenIsLive } from "./screen-live.js"

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

export function computer(state: ViewState, ui: { planOpen?: boolean } = {}): string {
  const live = screenIsLive(state.screen)
  const stage = state.screen.hidden
    ? `<section id="signing-cover" class="signing-cover">
        <div class="signing-card lg">
          <div class="lock">${icon("lock")}</div>
          <h1>${COPY.signingIn}</h1>
          <p>${COPY.signingWhy}</p>
        </div>
      </section>`
    : live && state.screen.liveUrl
      ? liveStreamFrame(state.screen.liveUrl, "live-stream computer-stream")
      : `<div class="computer-fallback">Connecting to Opero's screen…</div>`

  const islandTitle = state.screen.hidden
    ? "Signing in · screen hidden"
    : state.driver === "user"
      ? "You're in control"
      : "Opero is in control"

  const bottom =
    ui.planOpen && state.plan
      ? `<section id="goal-sheet" class="plan-sheet lg">
          <button id="plan-close" type="button" class="sheet-handle" aria-label="Hide the plan"></button>
          <p class="eyebrow">${COPY.goal}</p>
          <h2>${escapeHtml(state.plan.end)}</h2>
          <ul>${state.plan.steps
            .map((step, index) => {
              const status = step.done ? "done" : index === state.plan!.current ? "current" : "todo"
              return `<li data-status="${status}">${escapeHtml(step.text)}</li>`
            })
            .join("")}</ul>
          <div class="steer-row">
            <button id="skip-c" type="button">${COPY.skipC}</button>
            <button id="also-home" type="button">${COPY.alsoHome}</button>
          </div>
          ${composer({ placeholder: COPY.composerPlan, tone: "light" })}
        </section>`
      : state.driver === "user"
        ? `<div class="computer-bottom">
            <button id="give-back" type="button" class="give-back">${COPY.giveBack}</button>
          </div>`
        : `<div class="computer-bottom">
            <button id="plan-open" type="button" class="step-row lg">
              <span>${state.now ? escapeHtml(state.now.line) : ""}</span>
              <span>${state.now ? `${state.now.step}/${state.now.total}` : ""}</span>
            </button>
            <button id="take-over" type="button" class="take-over"${state.screen.hidden ? " disabled" : ""}>${COPY.takeOver}</button>
          </div>`

  return `<div class="computer-overlay" role="dialog" aria-label="Opero's computer" aria-modal="true">
    ${stage}
    <button id="computer-close" type="button" class="computer-close lg" aria-label="Close">${icon("close")}</button>
    <div id="control-island" class="control-island lg"><span class="drive-dot ${state.driver}"></span><div><strong>${islandTitle}</strong>${state.now ? `<p><bdi>${escapeHtml(state.now.site)}</bdi></p>` : ""}</div></div>
    ${bottom}
  </div>`
}