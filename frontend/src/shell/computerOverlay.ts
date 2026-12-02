/** Computer UI is an overlay — not a hash route. */
let open = false
const listeners = new Set<() => void>()

export function getComputerOverlayOpen(): boolean {
  return open
}

export function setComputerOverlayOpen(next: boolean): void {
  if (open === next) return
  open = next
  listeners.forEach((listener) => listener())
}

export function subscribeComputerOverlay(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}