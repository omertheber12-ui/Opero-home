import { useEffect, useState } from "react"

const KEYBOARD_THRESHOLD_PX = 80

export function useVisualViewportKeyboard(enabled: boolean): {
  open: boolean
  bottomInset: number
} {
  const [bottomInset, setBottomInset] = useState(0)

  useEffect(() => {
    if (!enabled) {
      setBottomInset(0)
      return
    }
    const viewport = window.visualViewport
    if (!viewport) return

    const update = () => {
      const gap = window.innerHeight - viewport.height - viewport.offsetTop
      const open = gap > KEYBOARD_THRESHOLD_PX
      setBottomInset(open ? Math.max(0, gap) : 0)
    }

    update()
    viewport.addEventListener("resize", update)
    viewport.addEventListener("scroll", update)
    window.addEventListener("resize", update)

    return () => {
      viewport.removeEventListener("resize", update)
      viewport.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [enabled])

  return { open: bottomInset > 0, bottomInset }
}