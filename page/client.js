// page/icons.ts
function operoMark(size = 28) {
  return `<svg class="opero-mark" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
    <rect width="28" height="28" rx="8" fill="var(--navy)"/>
    <rect x="5" y="5" width="18" height="18" rx="5" fill="#fff"/>
    <circle cx="14" cy="14" r="6.5" fill="var(--stage)"/>
    <circle cx="11.6" cy="13.4" r="1.5" fill="var(--mint)"/>
    <circle cx="16.4" cy="13.4" r="1.5" fill="var(--mint)"/>
  </svg>`;
}
function icon(name) {
  const paths = {
    home: `<path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19z"/>`,
    computer: `<rect x="3" y="4" width="18" height="12.5" rx="2.5"/><path d="M8.5 20.5h7M12 16.5v4"/>`,
    vault: `<rect x="3.5" y="4" width="17" height="15" rx="3"/><circle cx="12" cy="11.5" r="3.2"/>`,
    profile: `<circle cx="12" cy="8.2" r="4"/><path d="M4.5 20.5c0-4 3.4-6.8 7.5-6.8s7.5 2.8 7.5 6.8"/>`,
    plus: `<path d="M12 5v14M5 12h14"/>`,
    mic: `<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>`,
    send: `<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>`,
    close: `<path d="M6 6l12 12M18 6 6 18"/>`,
    check: `<path d="m5 12.5 4.5 4.5L19 7.5"/>`,
    chevron: `<path d="M6 9l6 6 6-6"/>`,
    hand: `<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12"/>`,
    lock: `<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`,
    "list-check": `<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l.8.8L6.5 5M4 12l.8.8 1.7-1.8M4 18l.8.8 1.7-1.8"/>`,
    calendar: `<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`
  };
  const size = name === "list-check" || name === "calendar" ? 18 : 24;
  return `<svg class="icon icon-${name}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

// page/dock.ts
function dock(opts) {
  const dot = opts.pending ? `<i id="opero-dot" aria-hidden="true"></i>` : "";
  const slot = (id, name, active, label) => `<button id="${id}" type="button" class="dock-slot${active ? " is-active" : ""}" aria-label="${label}">${icon(name)}</button>`;
  return `<nav class="dock lg" aria-label="Main">
    ${slot("dock-home", "home", opts.active === "home", "Home")}
    ${slot("dock-computer", "computer", opts.active === "computer", "Agent's computer")}
    <button id="dock-opero" type="button" class="dock-orb${opts.active === "chat" ? " is-active" : ""}" aria-label="${opts.pending ? "Chat with Opero, something needs your OK" : "Chat with Opero"}">${dot}<span class="dock-orb-mark" aria-hidden="true">${operoMark(40)}</span></button>
    ${slot("dock-vault", "vault", opts.active === "vault", "Vault")}
    ${slot("dock-account", "profile", opts.active === "profile", "Account")}
  </nav>
  <div class="dock-fade" aria-hidden="true"></div>`;
}

// page/copy.ts
var COPY = {
  notBuilt: "This screen is not built yet",
  ask: "What should I handle?",
  promptInsurance: "Check my insurance",
  promptReview: "Review what needs OK",
  promptToday: "Show what you did today",
  composerMission: "Type a mission\u2026",
  composerReply: "Reply to Opero\u2026",
  composerPlan: "Change the plan\u2026",
  needsEyebrow: "NEEDS YOUR OK",
  review: "Review with Opero",
  notNow: "Not now",
  approve: "Approve",
  nowEyebrow: "NOW",
  watch: "Watch",
  watchMyScreen: "Watch my screen",
  working: "Working on it",
  activityToday: "What Opero did today",
  nextUp: "Next up",
  live: "LIVE",
  offline: "Offline",
  takeOver: "Take over",
  giveBack: "Give back to Opero",
  signingIn: "Signing in\u2026",
  signingWhy: "I hide the screen while a password is on it. It comes back in a moment.",
  goal: "GOAL",
  skipC: "Skip Insurer C",
  alsoHome: "Also check home insurance"
};

// page/screen-live.ts
function screenIsLive(screen) {
  return Boolean(screen.liveUrl) && !screen.hidden;
}
function escapeAttr(text) {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
function liveStreamFrame(liveUrl, className) {
  return `<iframe class="${className}" src="${escapeAttr(liveUrl)}" title="Opero's live screen" referrerpolicy="no-referrer" loading="lazy" tabindex="-1" aria-hidden="true"></iframe>`;
}

// page/home.ts
function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function nowProgress(step, total) {
  const segments = Array.from({ length: total }, (_, index) => {
    const done = index < step;
    return `<i class="now-seg${done ? " is-done" : ""}" aria-hidden="true"></i>`;
  }).join("");
  return `<div class="now-progress" role="progressbar" aria-valuenow="${step}" aria-valuemin="1" aria-valuemax="${total}">${segments}</div>`;
}
function home(state) {
  const needs = state.needs ? `<section id="needs-card" class="needs-card needs-glow lg">
        <p class="eyebrow"><span class="dot pulse"></span>${COPY.needsEyebrow}</p>
        <h2>${escapeHtml(state.needs.title)}</h2>
        <p>${escapeHtml(state.needs.body)}</p>
        <div class="row">
          <button id="needs-review" type="button">${COPY.review}</button>
          <button id="needs-not-now" type="button">${COPY.notNow}</button>
        </div>
      </section>` : "";
  const live = screenIsLive(state.screen);
  const thumbBody = live && state.screen.liveUrl ? liveStreamFrame(state.screen.liveUrl, "live-stream thumb-stream") : `<div class="thumb-stage"></div>`;
  const thumbLive = live ? `<span class="live-badge"><i class="dot pulse"></i>${COPY.live}</span>` : `<span class="live-badge is-offline"><i class="dot"></i>${COPY.offline}</span>`;
  const now = state.now ? `<section id="now-card" class="now-card">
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
      </section>` : "";
  const today = `<section id="today" class="activity lg">
    <button id="today-toggle" type="button" class="activity-row" aria-expanded="false">
      <span class="activity-tile" aria-hidden="true">${icon("list-check")}</span>
      <span class="activity-label">${COPY.activityToday}</span>
      <span class="activity-count">${state.today.length}</span>
      <span class="activity-chevron" aria-hidden="true">${icon("chevron")}</span>
    </button>
    <ul id="today-list" hidden>${state.today.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
    ${state.next ? `<div class="activity-row activity-next" aria-labelledby="next-up-label">
      <span class="activity-tile" aria-hidden="true">${icon("calendar")}</span>
      <span class="activity-next-copy">
        <span id="next-up-label" class="activity-next-eyebrow">${COPY.nextUp}</span>
        <span id="next-up">${escapeHtml(state.next)}</span>
      </span>
    </div>` : ""}
  </section>`;
  return `<div class="ambient" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>
  <main class="screen-home">
    <header class="home-header">
      <div class="wordmark" dir="ltr" aria-label="Opero">${operoMark(28)}<span class="pero">PERO</span></div>
      ${live ? `<span class="live-pill lg"><i class="dot pulse"></i>${COPY.live}</span>` : `<span class="live-pill lg is-offline"><i class="dot"></i>${COPY.offline}</span>`}
    </header>
    <p class="greet">${escapeHtml(state.greeting)}</p>
    <h1 class="home-line">${escapeHtml(state.homeLine)}</h1>
    ${needs}${now}${today}
  </main>`;
}

// page/composer.ts
function composer(opts) {
  const shell = opts.tone === "dark" ? "lgd" : "lg";
  return `<form id="composer" class="composer ${shell}">
    <button id="composer-attach" type="button" data-dead="true" aria-label="Add a document">${icon("plus")}</button>
    <input id="composer-input" name="text" type="text" autocomplete="off" placeholder="${opts.placeholder}" />
    <button id="composer-mic" type="button" data-dead="true" aria-label="Record a voice message">${icon("mic")}</button>
    <button id="composer-send" type="submit" aria-label="Send" hidden>${icon("send")}</button>
  </form>`;
}

// page/chat.ts
function escapeHtml2(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function chat(state) {
  const empty = state.thread.length === 0 && !state.plan;
  const ambient = `<div class="ambient" aria-hidden="true"><i class="b1"></i><i class="b2"></i><i class="b3"></i></div>`;
  const live = screenIsLive(state.screen);
  const header = live ? `<header class="chat-header"><strong>Opero</strong><span class="live-mini"><i class="dot"></i>${COPY.live}</span></header>` : `<header class="chat-header"><strong>Opero</strong><span class="live-mini is-offline"><i class="dot"></i>${COPY.offline}</span></header>`;
  if (empty) {
    return `${ambient}<main class="screen-chat is-empty">
      ${header}
      <div class="chat-hero">
        <div class="agent-avatar" aria-hidden="true"></div>
        <h1>${escapeHtml2(state.greeting)}.</h1>
        <p>${COPY.ask}</p>
      </div>
      <div class="prompt-stack">
        <button id="prompt-insurance" type="button" class="prompt-chip lg">${COPY.promptInsurance}</button>
        <button id="prompt-ok" type="button" class="prompt-chip lg">${COPY.promptReview}</button>
        <button id="prompt-today" type="button" class="prompt-chip lg">${COPY.promptToday}</button>
      </div>
      ${composer({ placeholder: COPY.composerMission, tone: "light" })}
    </main>`;
  }
  const thread = state.thread.map(
    (line) => line.role === "user" ? `<p class="bubble-user">${escapeHtml2(line.text)}</p>` : `<div class="agent-row"><div class="agent-avatar sm" aria-hidden="true"></div><p class="agent-text">${escapeHtml2(line.text)}</p></div>`
  ).join("");
  const mission = state.plan ? `<section id="working-card" class="mission-card lg">
        <p>${COPY.working} ${state.plan.current + 1} of ${state.plan.steps.length}</p>
        <ul>${state.plan.steps.map((step, index) => {
    const status = step.done ? "done" : index === state.plan.current ? "current" : "todo";
    return `<li data-status="${status}">${escapeHtml2(step.text)}</li>`;
  }).join("")}</ul>
        <button id="now-watch" type="button">${COPY.watchMyScreen}</button>
      </section>` : "";
  const needs = state.needs ? `<section id="needs-card" class="approval-card lg">
        <p class="eyebrow">${COPY.needsEyebrow}</p>
        <h2>${escapeHtml2(state.needs.title)}</h2>
        <p>${escapeHtml2(state.needs.body)}</p>
        <div class="row">
          ${state.needs.actions.includes("approve") ? `<button id="needs-approve" type="button">${COPY.approve}</button>` : ""}
          ${state.needs.actions.includes("review") ? `<button id="needs-review" type="button">${COPY.review}</button>` : ""}
          ${state.needs.actions.includes("not-now") ? `<button id="needs-not-now" type="button">${COPY.notNow}</button>` : ""}
        </div>
      </section>` : "";
  const strip = state.now ? `<button id="status-strip" type="button" class="status-strip lg">${escapeHtml2(state.now.line)} \xB7 step ${state.now.step} of ${state.now.total} <span>${COPY.watch}</span></button>` : "";
  return `${ambient}<main class="screen-chat is-running">
    ${header}
    <div class="thread">${thread}${mission}${needs}</div>
    ${strip}
    ${composer({ placeholder: COPY.composerReply, tone: "light" })}
  </main>`;
}

// page/computer.ts
function escapeHtml3(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function computer(state, ui = {}) {
  const live = screenIsLive(state.screen);
  const stage = state.screen.hidden ? `<section id="signing-cover" class="signing-cover">
        <div class="signing-card lg">
          <div class="lock">${icon("lock")}</div>
          <h1>${COPY.signingIn}</h1>
          <p>${COPY.signingWhy}</p>
        </div>
      </section>` : live && state.screen.liveUrl ? liveStreamFrame(state.screen.liveUrl, "live-stream computer-stream") : `<div class="computer-fallback">Connecting to Opero's screen\u2026</div>`;
  const islandTitle = state.screen.hidden ? "Signing in \xB7 screen hidden" : state.driver === "user" ? "You're in control" : "Opero is in control";
  const bottom = ui.planOpen && state.plan ? `<section id="goal-sheet" class="plan-sheet lg">
          <button id="plan-close" type="button" class="sheet-handle" aria-label="Hide the plan"></button>
          <p class="eyebrow">${COPY.goal}</p>
          <h2>${escapeHtml3(state.plan.end)}</h2>
          <ul>${state.plan.steps.map((step, index) => {
    const status = step.done ? "done" : index === state.plan.current ? "current" : "todo";
    return `<li data-status="${status}">${escapeHtml3(step.text)}</li>`;
  }).join("")}</ul>
          <div class="steer-row">
            <button id="skip-c" type="button">${COPY.skipC}</button>
            <button id="also-home" type="button">${COPY.alsoHome}</button>
          </div>
          ${composer({ placeholder: COPY.composerPlan, tone: "light" })}
        </section>` : state.driver === "user" ? `<div class="computer-bottom">
            <button id="give-back" type="button" class="give-back">${COPY.giveBack}</button>
          </div>` : `<div class="computer-bottom">
            <button id="plan-open" type="button" class="step-row lg">
              <span>${state.now ? escapeHtml3(state.now.line) : ""}</span>
              <span>${state.now ? `${state.now.step}/${state.now.total}` : ""}</span>
            </button>
            <button id="take-over" type="button" class="take-over"${state.screen.hidden ? " disabled" : ""}>${COPY.takeOver}</button>
          </div>`;
  return `<div class="computer-overlay" role="dialog" aria-label="Opero's computer" aria-modal="true">
    ${stage}
    <button id="computer-close" type="button" class="computer-close lg" aria-label="Close">${icon("close")}</button>
    <div id="control-island" class="control-island lg"><span class="drive-dot ${state.driver}"></span><div><strong>${islandTitle}</strong>${state.now ? `<p><bdi>${escapeHtml3(state.now.site)}</bdi></p>` : ""}</div></div>
    ${bottom}
  </div>`;
}

// page/not-built.ts
function notBuilt() {
  return `<main id="not-found"><h1>${COPY.notBuilt}</h1></main>`;
}

// page/render.ts
function dockSlot(route2) {
  if (route2 === "chat") return "chat";
  if (route2 === "computer") return "computer";
  if (route2 === "vault") return "vault";
  if (route2 === "account") return "profile";
  return "home";
}
function render(state, route2, ui = {}) {
  const showNeedsOnHome = Boolean(state.needs) && !ui.dismissNeedsOnHome;
  const orbPending = Boolean(state.needs) && !(route2 === "home" && showNeedsOnHome);
  if (route2 === "vault" || route2 === "account") {
    return `${notBuilt()}${dock({ active: dockSlot(route2), pending: orbPending })}`;
  }
  if (route2 === "computer") {
    return computer(state, { planOpen: ui.planOpen });
  }
  if (route2 === "chat") {
    return `${chat(state)}${dock({ active: "chat", pending: orbPending })}`;
  }
  const homeView = showNeedsOnHome ? state : { ...state, needs: null };
  return `${home(homeView)}${dock({ active: "home", pending: orbPending })}`;
}

// page/route.ts
function parseRoute(hash) {
  const key = hash.replace(/^#/, "");
  if (key === "chat") return "chat";
  if (key === "computer") return "computer";
  if (key === "vault") return "vault";
  if (key === "account") return "account";
  return "home";
}
function routeHash(route2) {
  return `#${route2}`;
}

// page/actions.ts
function mapClick(id, state, route2) {
  if (id === "dock-home") return { route: "home" };
  if (id === "dock-opero") return { route: "chat" };
  if (id === "dock-computer") return { route: "computer" };
  if (id === "dock-vault") return { route: "vault" };
  if (id === "dock-account") return { route: "account" };
  if (id === "now-watch" || id === "status-strip") return { route: "computer" };
  if (id === "computer-close") return { route: route2 === "computer" ? "chat" : route2 };
  if (id === "plan-open") return { planOpen: true };
  if (id === "plan-close") return { planOpen: false };
  if (id === "prompt-today") return { route: "home", openToday: true };
  if (id === "prompt-ok") return { route: "home" };
  if (id === "prompt-insurance") return { frame: { type: "mission", text: COPY.promptInsurance } };
  if (id === "needs-approve") return { frame: { type: "answer", action: "approve" } };
  if (id === "needs-not-now") return { frame: { type: "answer", action: "not-now" }, dismissNeedsOnHome: true };
  if (id === "needs-review") return { route: "chat", frame: { type: "answer", action: "review" } };
  if (id === "skip-c") return { frame: { type: "steer", text: COPY.skipC } };
  if (id === "also-home") return { frame: { type: "steer", text: COPY.alsoHome } };
  if (id === "take-over") return { frame: { type: "driver", who: "user" } };
  if (id === "give-back") return { frame: { type: "driver", who: "agent" } };
  void state;
  return {};
}
function mapComposerSubmit(text, route2) {
  const trimmed = text.trim();
  if (!trimmed) return {};
  if (route2 === "computer") return { frame: { type: "steer", text: trimmed } };
  return { frame: { type: "mission", text: trimmed } };
}

// page/view-state.ts
function asString(value) {
  return typeof value === "string" ? value : "";
}
function asPhase(value) {
  if (value === "idle" || value === "running" || value === "waiting" || value === "signing-in") return value;
  return "idle";
}
function asDriver(value) {
  return value === "user" ? "user" : "agent";
}
function asNeeds(value) {
  if (!value || typeof value !== "object") return null;
  const o = value;
  const title = asString(o.title);
  const body = asString(o.body);
  const actionsRaw = Array.isArray(o.actions) ? o.actions : [];
  const actions = actionsRaw.filter(
    (a) => a === "approve" || a === "not-now" || a === "review"
  );
  if (!title && !body && actions.length === 0) return null;
  return { title, body, actions };
}
function asNow(value) {
  if (!value || typeof value !== "object") return null;
  const o = value;
  const step = typeof o.step === "number" ? o.step : 0;
  const total = typeof o.total === "number" ? o.total : 0;
  const line = asString(o.line);
  const site = asString(o.site);
  if (!line && !site && step === 0 && total === 0) return null;
  return { step, total, line, site };
}
function asPlan(value) {
  if (!value || typeof value !== "object") return null;
  const o = value;
  const end = asString(o.end);
  const current = typeof o.current === "number" ? o.current : 0;
  const stepsRaw = Array.isArray(o.steps) ? o.steps : [];
  const steps = stepsRaw.filter((s) => Boolean(s) && typeof s === "object").map((s) => ({
    id: asString(s.id),
    text: asString(s.text),
    done: Boolean(s.done)
  }));
  if (!end && steps.length === 0) return null;
  return { end, steps, current };
}
function asThread(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((line) => Boolean(line) && typeof line === "object").map((line) => ({
    role: line.role === "user" ? "user" : "agent",
    text: asString(line.text)
  }));
}
function asScreen(value) {
  if (!value || typeof value !== "object") {
    return { hidden: false, image: null, liveUrl: null };
  }
  const o = value;
  return {
    hidden: Boolean(o.hidden),
    image: typeof o.image === "string" ? o.image : null,
    liveUrl: typeof o.liveUrl === "string" ? o.liveUrl : null
  };
}
function shouldClearDismissNeeds(prev, next) {
  if (!next) return true;
  if (!prev) return true;
  if (prev.title !== next.title || prev.body !== next.body) return true;
  if (JSON.stringify(prev.actions) !== JSON.stringify(next.actions)) return true;
  return false;
}
function acceptViewState(raw) {
  if (!raw || typeof raw !== "object") return null;
  const o = raw;
  if (o.type !== "state") return null;
  return {
    type: "state",
    greeting: asString(o.greeting),
    homeLine: asString(o.homeLine),
    needs: asNeeds(o.needs),
    now: asNow(o.now),
    today: Array.isArray(o.today) ? o.today.map((line) => asString(line)) : [],
    next: asString(o.next),
    thread: asThread(o.thread),
    plan: asPlan(o.plan),
    phase: asPhase(o.phase),
    driver: asDriver(o.driver),
    screen: asScreen(o.screen)
  };
}

// page/client.ts
var route = parseRoute(location.hash);
var latest = null;
var planOpen = false;
var dismissNeedsOnHome = false;
var openToday = false;
var app = document.querySelector("#app");
var socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`);
function draw() {
  if (!latest) return;
  app.innerHTML = render(latest, route, { planOpen, dismissNeedsOnHome });
  if (openToday) {
    const list = app.querySelector("#today-list");
    const toggle = app.querySelector("#today-toggle");
    if (list instanceof HTMLElement) list.hidden = false;
    if (toggle instanceof HTMLElement) toggle.setAttribute("aria-expanded", "true");
    openToday = false;
  }
  history.replaceState(null, "", routeHash(route));
}
function send(frame) {
  socket.send(JSON.stringify(frame));
}
socket.addEventListener("message", (event) => {
  let parsed;
  try {
    parsed = JSON.parse(String(event.data));
  } catch {
    return;
  }
  const state = acceptViewState(parsed);
  if (!state) return;
  if (shouldClearDismissNeeds(latest?.needs ?? null, state.needs)) {
    dismissNeedsOnHome = false;
  }
  latest = state;
  draw();
});
window.addEventListener("hashchange", () => {
  route = parseRoute(location.hash);
  draw();
});
app.addEventListener("click", (event) => {
  const target = event.target;
  const dead = target.closest("[data-dead='true']");
  if (dead) {
    event.preventDefault();
    return;
  }
  const el = target.closest("[id]");
  if (!el || !latest) return;
  if (el.id === "today-toggle") {
    const list = app.querySelector("#today-list");
    if (list instanceof HTMLElement) {
      list.hidden = !list.hidden;
      el.setAttribute("aria-expanded", list.hidden ? "false" : "true");
    }
    return;
  }
  const result = mapClick(el.id, latest, route);
  if (result.route) route = result.route;
  if (result.planOpen !== void 0) planOpen = result.planOpen;
  if (result.dismissNeedsOnHome) dismissNeedsOnHome = true;
  if (result.openToday) openToday = true;
  if (result.frame) send(result.frame);
  draw();
});
app.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = app.querySelector("#composer-input");
  const text = input instanceof HTMLInputElement ? input.value : "";
  const result = mapComposerSubmit(text, route);
  if (result.frame) send(result.frame);
  if (input instanceof HTMLInputElement) input.value = "";
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && route === "computer") {
    route = "chat";
    planOpen = false;
    draw();
  }
});
