import { icon } from "./icons.js"

export function composer(opts: { placeholder: string; tone: "light" | "dark" }): string {
  const shell = opts.tone === "dark" ? "lgd" : "lg"
  return `<form id="composer" class="composer ${shell}">
    <button id="composer-attach" type="button" data-dead="true" aria-label="Add a document">${icon("plus")}</button>
    <input id="composer-input" name="text" type="text" autocomplete="off" placeholder="${opts.placeholder}" />
    <button id="composer-mic" type="button" data-dead="true" aria-label="Record a voice message">${icon("mic")}</button>
    <button id="composer-send" type="submit" aria-label="Send" hidden>${icon("send")}</button>
  </form>`
}