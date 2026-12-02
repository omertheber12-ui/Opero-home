import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react"
import { useVisualViewportKeyboard } from "../hooks/useVisualViewportKeyboard"
import { setChatKeyboardState } from "../shell/chatKeyboard"
import Composer from "../components/Composer"
import { NotImplementedError } from "../components/composerMachine"
import { AgentAvatar } from "../components/marks/AgentAvatar"
import { Wordmark } from "../components/marks/Wordmark"
import { useI18n } from "../i18n/I18nProvider"
import { setComputerOverlayOpen } from "../shell/computerOverlay"
import { useChatVM } from "../vm/useChatVM.ts"
import { useHomeVM } from "../vm/useHomeVM.ts"
import { useHouseChatSend } from "../vm/houseShell.tsx"
import { usePending } from "../vm/usePending"
import { useSocketState } from "../vm/socketStore.tsx"
import type { ChatLineVM } from "../vm/types.ts"
import { ACTIVITY_OPEN_KEY } from "./activityOpen"
import AgentMessage from "./AgentMessage"
import ApprovalCard from "./ApprovalCard"
import CredentialCard from "./CredentialCard"
import { greetingCatalogKey } from "./homeCopy"
import MissionCard from "./MissionCard"
import PromptChip from "./PromptChip"
import StatusStrip from "./StatusStrip"
import UserBubble from "./UserBubble"
import "./Chat.css"

function lineKey(line: ChatLineVM, index: number): string {
  return line.id || `line-${index}`
}

export default function Chat() {
  const { t, locale } = useI18n()
  const home = useHomeVM()
  const chat = useChatVM()
  const { send: houseSend, fixtures: houseFixtures } = useHouseChatSend()
  const socket = useSocketState()
  const { items: pendingItems, resolve } = usePending(false)
  const [localLines, setLocalLines] = useState<ChatLineVM[]>([])
  const [credentialDismissed, setCredentialDismissed] = useState(false)
  const keyboard = useVisualViewportKeyboard(true)

  useEffect(() => {
    setChatKeyboardState(keyboard)
    return () => setChatKeyboardState({ open: false, bottomInset: 0 })
  }, [keyboard.bottomInset, keyboard.open])

  const lines = useMemo(
    () => [...chat.lines, ...localLines],
    [chat.lines, localLines],
  )

  const pendingCount = pendingItems.length
  const showEmpty = lines.length === 0
  const greetKey = greetingCatalogKey(new Date().getHours())
  const live = chat.connection === "live"
  const connText =
    locale === "he" ? (live ? "מחובר" : "לא מחובר") : live ? "Live" : "Offline"
  const readyBadge = live
    ? locale === "he"
      ? "מוכן"
      : "Ready"
    : locale === "he"
      ? "לא מוכן"
      : "Not ready"

  const mission = chat.mission
  const showStrip =
    chat.showStatusStrip && mission != null && mission.status === "running"

  const showCredential = chat.credentialActive && !credentialDismissed

  const placeholder = showEmpty ? t("composer.mission") : t("composer.reply")

  const appendUserLine = useCallback((text: string) => {
    setLocalLines((prev) => [
      ...prev,
      { id: `local-${prev.length}`, role: "user", text },
    ])
  }, [])

  const onInsurance = useCallback(() => {
    const text = t("prompt.insurance")
    appendUserLine(text)
    if (!houseFixtures && houseSend) houseSend({ type: "mission", text })
  }, [appendUserLine, houseFixtures, houseSend, t])

  const onReviewPending = useCallback(() => {
    window.location.hash = "#home"
  }, [])

  const onToday = useCallback(() => {
    sessionStorage.setItem(ACTIVITY_OPEN_KEY, "1")
    window.location.hash = "#home"
  }, [])

  const onWatch = useCallback(() => {
    setComputerOverlayOpen(true)
  }, [])

  const onApprove = useCallback(
    (id: string) => {
      resolve(id)
    },
    [resolve],
  )

  const onDecline = useCallback(
    (id: string) => {
      resolve(id)
    },
    [resolve],
  )

  const reversedLines = useMemo(() => [...lines].reverse(), [lines])

  const chatStyle = {
    "--chat-keyboard-inset": keyboard.open ? `${keyboard.bottomInset}px` : "0px",
  } as CSSProperties

  return (
    <div
      className={`chat${showEmpty ? " chat--empty" : " chat--thread"}${
        keyboard.open ? " chat--keyboard" : ""
      }`}
      style={chatStyle}
      data-testid="chat-screen"
    >
      <header className="chat__header">
        <Wordmark />
        <div
          className={`chat__status lg type-live${live ? "" : " chat__status--offline"}`}
          dir="ltr"
        >
          <span
            className={`chat__status-dot${live ? " pulse-dot" : ""}`}
            aria-hidden
          />
          <span>{t(live ? "status.live" : "status.offline")}</span>
        </div>
        <span id="conn-text" className="sr-only">
          {connText}
        </span>
        <h2 id="chat-heading" className="sr-only">
          Mission
        </h2>
        <span id="ready-badge" className="sr-only">
          {readyBadge}
        </span>
      </header>

      {showEmpty ? (
        <section className="chat__hero" data-testid="chat-empty">
          <AgentAvatar size={76} />
          <p className="chat__greeting type-body-lg">
            {t(greetKey)}, {home.userName}
          </p>
          <p className="chat__ask type-display-m">{t("chat.ask")}</p>
          <div className="chat__prompts">
            <PromptChip
              icon="shield"
              label={t("prompt.insurance")}
              onPress={onInsurance}
            />
            <PromptChip
              icon="list-check"
              label={t("prompt.review")}
              badge={pendingCount > 0 ? pendingCount : undefined}
              onPress={onReviewPending}
            />
            <PromptChip
              icon="calendar"
              label={t("prompt.today")}
              onPress={onToday}
            />
          </div>
          <div id="thread" className="sr-only" data-testid="chat-thread" />
        </section>
      ) : (
        <>
          <div className="chat__fade" aria-hidden />
          <div id="thread" className="chat__thread" data-testid="chat-thread">
            {reversedLines.map((line, index) => {
              const key = lineKey(line, index)
              if (line.role === "user") {
                return <UserBubble key={key} text={line.text} />
              }
              return (
                <AgentMessage
                  key={key}
                  text={line.text}
                  thinking={line.thinking}
                />
              )
            })}
            {chat.thinking && lines.length > 0 ? (
              <AgentMessage text="" thinking />
            ) : null}
            {mission ? <MissionCard mission={mission} onWatch={onWatch} /> : null}
            {showCredential ? (
              <CredentialCard
                onSave={() => {
                  const requestId = socket.credentialRequest?.id
                  if (!houseFixtures && houseSend && requestId) {
                    houseSend({
                      type: "credential_save",
                      requestId,
                      fields: [],
                    })
                  }
                  setCredentialDismissed(true)
                }}
                onSkip={() => {
                  const requestId = socket.credentialRequest?.id
                  if (!houseFixtures && houseSend && requestId) {
                    houseSend({ type: "credential_skip", requestId })
                  }
                  setCredentialDismissed(true)
                }}
                onCollapse={() => setCredentialDismissed(true)}
              />
            ) : null}
            {pendingItems.map((item) => (
              <ApprovalCard
                key={item.id}
                item={item}
                onApprove={onApprove}
                onDecline={onDecline}
              />
            ))}
          </div>
        </>
      )}

      <div className="chat__bottom">
        {showStrip && mission ? (
          <StatusStrip mission={mission} onWatch={onWatch} />
        ) : null}
        <Composer
          tone="light"
          placeholder={placeholder}
          onSend={({ text }) => {
            const trimmed = text.trim()
            if (!trimmed) return Promise.resolve()
            appendUserLine(trimmed)
            if (!houseFixtures && houseSend) {
              houseSend({ type: "mission", text: trimmed })
              return Promise.resolve()
            }
            return Promise.reject(new NotImplementedError())
          }}
        />
      </div>
    </div>
  )
}