import { useCallback } from "react"
import { mapPictureClick } from "../lib/pointer.js"
import { remoteInputToHouseMessage } from "../lib/houseOutbound.ts"
import type { RemoteInput } from "./types.ts"
import { useHouseSend } from "./HouseProvider.tsx"
import { useSocketState } from "./socketStore.tsx"
import { useFixtures } from "./useFixtures.ts"

export function useHouseComputerHandlers() {
  const send = useHouseSend()
  const fixtures = useFixtures()
  const socket = useSocketState()
  const screenW = socket.screen?.width ?? 1280
  const screenH = socket.screen?.height ?? 800

  const onTakeOver = useCallback(() => {
    if (fixtures || !send) return
    send({ type: "driver", text: "user" })
  }, [fixtures, send])

  const onGiveBack = useCallback(() => {
    if (fixtures || !send) return
    send({ type: "driver", text: "agent" })
  }, [fixtures, send])

  const onRemoteInput = useCallback(
    (input: RemoteInput) => {
      if (fixtures || !send) return
      const message = remoteInputToHouseMessage(input)
      if (message) send(message)
    },
    [fixtures, send],
  )

  const mapStreamClick = useCallback(
    (clientX: number, clientY: number, rect: DOMRect) => {
      const point = mapPictureClick({
        boxLeft: rect.left,
        boxTop: rect.top,
        boxWidth: rect.width,
        boxHeight: rect.height,
        clientX,
        clientY,
        imageWidth: screenW,
        imageHeight: screenH,
      })
      if (!point) return null
      return { kind: "click" as const, x: point.x, y: point.y }
    },
    [screenH, screenW],
  )

  return { onTakeOver, onGiveBack, onRemoteInput, mapStreamClick, send, fixtures }
}

export function useHouseChatSend() {
  const send = useHouseSend()
  const fixtures = useFixtures()
  return { send, fixtures }
}