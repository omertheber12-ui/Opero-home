import { selectChatVM } from "./adapters/chat.ts"
import {
  chatFixture,
  chatFixtureVariants,
  type ChatFixtureVariant,
} from "./fixtures.ts"
import { useSocketState } from "./socketStore.tsx"
import { useFixtures } from "./useFixtures.ts"
import type { ChatVM } from "./types.ts"

function fixtureChatVM(): ChatVM {
  if (typeof window === "undefined") return chatFixture
  const variant = new URLSearchParams(window.location.search).get("chatVariant")
  if (variant && variant in chatFixtureVariants) {
    return chatFixtureVariants[variant as ChatFixtureVariant]
  }
  return chatFixture
}

export function useChatVM(): ChatVM {
  const fixtures = useFixtures()
  const state = useSocketState()
  if (fixtures) return fixtureChatVM()
  return selectChatVM(state)
}