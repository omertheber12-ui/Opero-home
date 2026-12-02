import type { CatalogKey } from "../i18n/catalog.ts"

export function greetingCatalogKey(hour: number): CatalogKey {
  if (hour < 12) return "greet.morning"
  if (hour < 17) return "greet.afternoon"
  if (hour < 22) return "greet.evening"
  return "greet.night"
}

export function headlineCatalogKey(count: number): CatalogKey {
  if (count === 0) return "home.headline.clear"
  if (count === 1) return "home.headline.one"
  return "home.headline.many"
}