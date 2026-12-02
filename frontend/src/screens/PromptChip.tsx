import { Icon } from "../components/Icon"
import type { PromptChipProps } from "../vm/types.ts"
import "./PromptChip.css"

export default function PromptChip({ icon, label, badge, onPress }: PromptChipProps) {
  return (
    <button type="button" className="prompt-chip lg" onClick={onPress}>
      <Icon name={icon} size={18} />
      <span className="prompt-chip__label type-body">{label}</span>
      {badge != null && badge > 0 ? (
        <span className="prompt-chip__badge" aria-hidden>
          {badge}
        </span>
      ) : null}
    </button>
  )
}