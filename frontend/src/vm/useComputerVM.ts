import { selectComputerVM } from "./adapters/computer.ts"
import {
  computerFixture,
  computerFixtureVariants,
  type ComputerFixtureVariant,
} from "./fixtures.ts"
import { useSocketState } from "./socketStore.tsx"
import { useFixtures } from "./useFixtures.ts"
import type { ComputerVM } from "./types.ts"

function fixtureComputerVM(): ComputerVM {
  if (typeof window !== "undefined") {
    const variant = new URLSearchParams(window.location.search).get(
      "computerVariant",
    ) as ComputerFixtureVariant | null
    if (variant && variant in computerFixtureVariants) {
      return computerFixtureVariants[variant]
    }
  }
  return computerFixture
}

export function useComputerVM(): ComputerVM {
  const fixtures = useFixtures()
  const state = useSocketState()
  if (fixtures) return fixtureComputerVM()
  return selectComputerVM(state)
}