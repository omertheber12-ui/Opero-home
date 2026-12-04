import type { ViewState } from "../shared/types.js"

export function screenIsLive(screen: ViewState["screen"]): boolean {
  return Boolean(screen.liveUrl) && !screen.hidden
}

function escapeAttr(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

/** Embed Browserbase live-view. pointer-events none so parent controls receive taps. */
export function liveStreamFrame(liveUrl: string, className: string): string {
  return `<iframe class="${className}" src="${escapeAttr(liveUrl)}" title="Opero's live screen" referrerpolicy="no-referrer" loading="lazy" tabindex="-1" aria-hidden="true"></iframe>`
}
