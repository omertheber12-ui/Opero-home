export type Route = "home" | "chat" | "computer" | "vault" | "account"

export function parseRoute(hash: string): Route {
  const key = hash.replace(/^#/, "")
  if (key === "chat") return "chat"
  if (key === "computer") return "computer"
  if (key === "vault") return "vault"
  if (key === "account") return "account"
  return "home"
}

export function routeHash(route: Route): string {
  return `#${route}`
}