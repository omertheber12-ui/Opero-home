const NAME_KEY = "opero.name"

export function savedUserName(): string {
  if (typeof localStorage === "undefined") return ""
  try {
    return localStorage.getItem(NAME_KEY) || ""
  } catch {
    return ""
  }
}

export function storeUserName(name: string): void {
  if (typeof localStorage === "undefined") return
  try {
    localStorage.setItem(NAME_KEY, name.trim())
  } catch {
    /* ignore quota / privacy mode */
  }
}