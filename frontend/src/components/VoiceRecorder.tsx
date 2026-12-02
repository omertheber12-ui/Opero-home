import { formatVoiceTimer } from "./composerMachine"
import "./VoiceRecorder.css"

export interface VoiceRecorderProps {
  label: string
  elapsedMs: number
  reducedMotion?: boolean
}

export default function VoiceRecorder({ label, elapsedMs, reducedMotion }: VoiceRecorderProps) {
  return (
    <div className="voice-recorder" aria-live="polite">
      <span className="voice-recorder__label">{label}</span>
      <div className="voice-recorder__bars" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <span
            key={i}
            className={`voice-recorder__bar${reducedMotion ? "" : " wave-bar"}`}
          />
        ))}
      </div>
      <time className="voice-recorder__timer">{formatVoiceTimer(elapsedMs)}</time>
    </div>
  )
}