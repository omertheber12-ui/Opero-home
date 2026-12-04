import { icon } from "./icons.js"

export type DockSlot = "home" | "computer" | "chat" | "vault" | "profile"

export function dock(opts: { active: DockSlot; pending: boolean }): string {
  const dot = opts.pending ? `<i id="opero-dot" aria-hidden="true"></i>` : ""
  const slot = (id: string, name: Parameters<typeof icon>[0], active: boolean, label: string) =>
    `<button id="${id}" type="button" class="dock-slot${active ? " is-active" : ""}" aria-label="${label}">${icon(name)}</button>`
  return `<nav class="dock lg" aria-label="Main">
    ${slot("dock-home", "home", opts.active === "home", "Home")}
    ${slot("dock-computer", "computer", opts.active === "computer", "Agent's computer")}
    <button id="dock-opero" type="button" class="dock-orb opero-face${opts.active === "chat" ? " is-active" : ""}" aria-label="${opts.pending ? "Chat with Opero, something needs your OK" : "Chat with Opero"}">${dot}</button>
    ${slot("dock-vault", "vault", opts.active === "vault", "Vault")}
    ${slot("dock-account", "profile", opts.active === "profile", "Account")}
  </nav>
  <div class="dock-fade" aria-hidden="true"></div>`
}