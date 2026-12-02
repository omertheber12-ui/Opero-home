import { selectHomeVM } from "./adapters/home.ts"
import { homeFixture } from "./fixtures.ts"
import { useSocketState } from "./socketStore.tsx"
import { useFixtures } from "./useFixtures.ts"
import type { HomeVM } from "./types.ts"

export function useHomeVM(): HomeVM {
  const fixtures = useFixtures()
  const state = useSocketState()
  if (fixtures) return homeFixture
  return selectHomeVM(state)
}