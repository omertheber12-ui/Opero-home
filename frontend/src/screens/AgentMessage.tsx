import { useI18n } from "../i18n/I18nProvider"
import type { AgentMessageProps } from "../vm/types.ts"
import "./AgentMessage.css"

export default function AgentMessage({ text, thinking }: AgentMessageProps) {
  const { t } = useI18n()

  if (thinking && !text.trim()) {
    return (
      <p className="agent-message agent-message--thinking type-body" data-testid="agent-thinking">
        {t("mission.working")}
      </p>
    )
  }

  return (
    <div
      className={`agent-message type-chat${thinking ? " agent-message--thinking" : ""}`}
      data-testid="agent-message"
    >
      {text}
      {thinking ? <span className="agent-message__dots" aria-hidden>…</span> : null}
    </div>
  )
}