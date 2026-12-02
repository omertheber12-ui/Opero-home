import { Icon } from "./Icon"
import "./FileChip.css"

export interface FileChipProps {
  name: string
  onRemove(): void
  removeLabel: string
}

export default function FileChip({ name, onRemove, removeLabel }: FileChipProps) {
  return (
    <div className="file-chip lg">
      <Icon name="document" size={16} />
      <span className="file-chip__name">{name}</span>
      <button
        type="button"
        className="file-chip__remove"
        aria-label={removeLabel}
        onClick={onRemove}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  )
}