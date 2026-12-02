const NAME_KEY = "opero.name"

export function savedUserName(): string {
  if (typeof localStorage === "undefined") return ""
  try {
    return localStorage.getItem(NAME_KEY) || ""
  } catch {
    return ""
  }
}