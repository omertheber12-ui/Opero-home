/** The error's message, or `fallback` when it has none. */
export function errorText(error: unknown, fallback = ""): string {
  return error instanceof Error && error.message ? error.message : fallback
}
