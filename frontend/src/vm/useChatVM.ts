import { selectChatVM } from "./adapters/chat.ts"
import { chatFixture } from "./fixtures.ts"
import { useSocketState } from "./socketStore.tsx"
import { useFixtures } from "./useFixtures.ts"
import type { ChatVM } from "./types.ts"

export function useChatVM(): ChatVM {
  const fixtures = useFixtures()
  const state = useSocketState()
  if (fixtures) return chatFixture
  return selectChatVM(state)
}