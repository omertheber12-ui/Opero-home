/** Chat composer keyboard inset (visualViewport) — shared with AppShell dock hide. */

export type ChatKeyboardState = {
  open: boolean
  bottomInset: number
}

let state: ChatKeyboardState = { open: false, bottomInset: 0 }
const listeners = new Set<() => void>()

export function getChatKeyboardState(): ChatKeyboardState {
  return state
}

export function setChatKeyboardState(next: ChatKeyboardState): void {
  if (state.open === next.open && state.bottomInset === next.bottomInset) return
  state = next
  listeners.forEach((listener) => listener())
}

export function subscribeChatKeyboard(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}