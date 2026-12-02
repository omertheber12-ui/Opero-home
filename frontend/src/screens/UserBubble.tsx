import type { UserBubbleProps } from "../vm/types.ts"
import "./UserBubble.css"

export default function UserBubble({ text }: UserBubbleProps) {
  return (
    <div className="user-bubble type-chat" data-testid="user-bubble">
      {text}
    </div>
  )
}