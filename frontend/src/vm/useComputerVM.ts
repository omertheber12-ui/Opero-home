import { selectComputerVM } from "./adapters/computer.ts"
import { computerFixture } from "./fixtures.ts"
import { useSocketState } from "./socketStore.tsx"
import { useFixtures } from "./useFixtures.ts"
import type { ComputerVM } from "./types.ts"

export function useComputerVM(): ComputerVM {
  const fixtures = useFixtures()
  const state = useSocketState()
  if (fixtures) return computerFixture
  return selectComputerVM(state)
}