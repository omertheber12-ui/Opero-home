import { selectHomeVM } from "./adapters/home.ts"
import { homeFixture, homeFixtureVariants, type HomeFixtureVariant } from "./fixtures.ts"
import { useSocketState } from "./socketStore.tsx"
import { useFixtures } from "./useFixtures.ts"
import type { HomeVM } from "./types.ts"

function fixtureHomeVM(): HomeVM {
  if (typeof window === "undefined") return homeFixture
  const variant = new URLSearchParams(window.location.search).get("homeVariant")
  if (variant && variant in homeFixtureVariants) {
    return homeFixtureVariants[variant as HomeFixtureVariant]
  }
  return homeFixture
}

export function useHomeVM(): HomeVM {
  const fixtures = useFixtures()
  const state = useSocketState()
  if (fixtures) return fixtureHomeVM()
  return selectHomeVM(state)
}