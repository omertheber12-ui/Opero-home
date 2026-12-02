import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type WheelEvent,
} from "react"
import { Icon } from "../components/Icon"
import { useI18n } from "../i18n/I18nProvider"
import { useReducedMotion } from "../hooks/useReducedMotion"
import { setComputerOverlayOpen } from "../shell/computerOverlay"
import { useComputerVM } from "../vm/useComputerVM.ts"
import type { RemoteInput } from "../vm/types.ts"
import ControlIsland from "./ControlIsland"
import "./Computer.css"
import { isEmptyMission } from "./computerMachine"
import PlanSheet from "./PlanSheet"
import { useComputerMachine } from "./useComputerMachine"
import { useFocusTrap } from "./useFocusTrap"
import { useIdleFade } from "./useIdleFade"

type ComputerProps = {
  open?: boolean
  onRemoteInput?(event: RemoteInput): void
  onTakeOver?(): void
  onGiveBack?(): void
  onPlanMessage?(input: { text: string; files: File[]; voice?: Blob }): void
  onGoalEdit?(goal: string): void
  mapStreamClick?(
    clientX: number,
    clientY: number,
    rect: DOMRect,
  ): RemoteInput | null
}

export default function Computer({
  open = true,
  onRemoteInput,
  onTakeOver,
  onGiveBack,
  onPlanMessage,
  onGoalEdit,
  mapStreamClick,
}: ComputerProps) {
  const { t, locale } = useI18n()
  const reducedMotion = useReducedMotion()
  const vm = useComputerVM()
  const dialogRef = useRef<HTMLDivElement>(null)
  const { state, userDriving, send } = useComputerMachine(vm, open)
  const screenAlt = locale === "he" ? "מחשב" : "Computer"
  const [spinning, setSpinning] = useState(false)
  const pauseLabel = locale === "he" ? "השהיית הסוכן" : "Pause agent"
  const resumeLabel = locale === "he" ? "המשך הסוכן" : "Resume agent"
  const computerLabel =
    locale === "he" ? "המחשב של הסוכן" : "Agent’s computer"
  const driverHint = userDriving
    ? locale === "he"
      ? "אתם נוהגים"
      : "You are driving"
    : locale === "he"
      ? "Opero נוהג"
      : "Opero is driving"

  const signin = vm.passwordOnScreen
  const empty = isEmptyMission(vm.mission)
  const idleFade = useIdleFade({
    passwordOnScreen: signin,
    planOpen: state.planOpen,
    userDriving,
    controlsAwake: state.controlsAwake,
  })

  useFocusTrap(dialogRef, true)

  useEffect(() => {
    if (!state.handoverSpin || reducedMotion) {
      setSpinning(state.handoverSpin)
      return
    }
    setSpinning(true)
    const id = window.setTimeout(() => setSpinning(false), 750)
    return () => window.clearTimeout(id)
  }, [state.handoverSpin, reducedMotion])

  const finishClose = useCallback(() => {
    setComputerOverlayOpen(false)
  }, [])

  const requestClose = useCallback(() => {
    if (userDriving) {
      send({ type: "request_close", userDriving: true })
      return
    }
    finishClose()
  }, [finishClose, send, userDriving])

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.preventDefault()
        if (state.closeConfirm) {
          send({ type: "dismiss_close_confirm" })
          return
        }
        requestClose()
      }
    },
    [requestClose, send, state.closeConfirm],
  )

  const onStreamPointer = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      if (userDriving && vm.streamState === "live" && onRemoteInput) {
        const rect = event.currentTarget.getBoundingClientRect()
        const mapped = mapStreamClick
          ? mapStreamClick(event.clientX, event.clientY, rect)
          : {
              kind: "click" as const,
              x: Math.round(((event.clientX - rect.left) / rect.width) * 1280),
              y: Math.round(((event.clientY - rect.top) / rect.height) * 800),
            }
        if (mapped) onRemoteInput(mapped)
        return
      }
      if (!userDriving && !signin && !state.planOpen) {
        send({ type: "tap_screen" })
      }
    },
    [mapStreamClick, onRemoteInput, send, signin, state.planOpen, userDriving, vm.streamState],
  )

  const onStreamWheel = useCallback(
    (event: WheelEvent<HTMLButtonElement>) => {
      if (!userDriving || !onRemoteInput) return
      event.preventDefault()
      onRemoteInput({ kind: "scroll", dx: 0, dy: event.deltaY })
    },
    [onRemoteInput, userDriving],
  )

  const onStreamKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>) => {
      if (!userDriving || !onRemoteInput) return
      if (event.key === "Enter" || event.key === "Tab" || event.key === "Backspace") {
        event.preventDefault()
        onRemoteInput({ kind: "press", key: event.key })
        return
      }
      if (
        event.key.length === 1 &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault()
        onRemoteInput({ kind: "type", text: event.key })
      }
    },
    [onRemoteInput, userDriving],
  )

  const onTakeOverPress = useCallback(() => {
    if (signin) return
    send({ type: "take_over" })
    onTakeOver?.()
  }, [onTakeOver, send, signin])

  const onGiveBackPress = useCallback(() => {
    onGiveBack?.()
    send({ type: "give_back_ui" })
  }, [onGiveBack, send])

  const streamSrc = typeof vm.streamSrc === "string" ? vm.streamSrc : undefined
  const showStream = !signin && !empty && vm.streamState === "live" && streamSrc
  const glassExtra = idleFade ? " lgx" : ""

  const streamStatus =
    vm.streamState === "connecting"
      ? t("computer.connecting")
      : vm.streamState === "lost"
        ? t("computer.lost")
        : null

  if (empty) {
    return (
      <div
        id="full"
        role="dialog"
        aria-modal="true"
        aria-label={computerLabel}
        className="computer computer--empty"
        data-testid="computer-overlay"
        ref={dialogRef}
        hidden={!open}
        onKeyDown={onKeyDown}
      >
        <img id="screen" alt={screenAlt} hidden />
        <p id="driver-hint" className="sr-only">
          {driverHint}
        </p>
        <button type="button" id="take" hidden>
          {pauseLabel}
        </button>
        <button type="button" id="hand" hidden>
          {resumeLabel}
        </button>
        <p className="computer-empty__text type-body-lg">{t("computer.nothingRunning")}</p>
        <button type="button" className="computer-empty__close lg" onClick={finishClose}>
          {t("a11y.close")}
        </button>
      </div>
    )
  }

  return (
    <div
      id="full"
      role="dialog"
      aria-modal="true"
      aria-label={computerLabel}
      className="computer"
      data-testid="computer-overlay"
      ref={dialogRef}
      hidden={!open}
      onKeyDown={onKeyDown}
    >
      <div
        className="computer__stage"
        data-signin={signin || undefined}
        data-stream={vm.streamState}
      >
        <button
          type="button"
          className={`computer__stream-hit${showStream ? "" : " computer__stream-hit--placeholder"}`}
          onClick={onStreamPointer}
          onWheel={onStreamWheel}
          onKeyDown={onStreamKeyDown}
          tabIndex={userDriving ? 0 : -1}
          aria-label={t("a11y.computer")}
          aria-hidden={signin && !showStream ? true : undefined}
        >
          <img
            id="screen"
            className="computer__screen"
            src={showStream ? streamSrc : undefined}
            alt={screenAlt}
            hidden={!showStream}
          />
        </button>

        {signin ? (
          <div className="computer-signin" data-testid="computer-signin">
            <div className="computer-signin__veil" aria-hidden />
            <div className="computer-signin__card lgd">
              <Icon name="lock" size={28} aria-hidden />
              <p className="type-title-s">{t("computer.signingIn")}</p>
              <p className="type-body">{t("computer.signingInWhy")}</p>
            </div>
          </div>
        ) : null}

        {streamStatus ? (
          <p className="computer__status-pill lgd type-label" data-testid="computer-stream-status">
            {streamStatus}
          </p>
        ) : null}
      </div>

      <div
        className={`computer__chrome${idleFade ? " computer__chrome--idle" : ""}`}
        data-awake={state.controlsAwake || undefined}
      >
        <button
          type="button"
          className={`computer__close lg${glassExtra}`}
          onClick={requestClose}
          aria-label={t("a11y.close")}
        >
          <Icon name="close" size={20} />
        </button>

        {!signin && !state.planOpen ? (
          <button
            type="button"
            className={`computer__step-row lg${glassExtra}`}
            data-testid="computer-step-row"
            onClick={() => send({ type: "toggle_plan" })}
          >
            <span className="type-label">{t("now.step", { n: vm.mission.currentIndex + 1 })}</span>
            <span className="computer__step-title type-small">
              <bdi>
                {vm.mission.steps[vm.mission.currentIndex]?.text ?? vm.mission.title}
              </bdi>
            </span>
            <Icon name="expand" size={18} aria-hidden />
          </button>
        ) : null}

        <ControlIsland
          expanded={state.islandExpanded}
          userDriving={userDriving}
          signin={signin}
          handoverSpin={spinning}
          mission={vm.mission}
          onPress={() => send({ type: "tap_island" })}
        />

        <p id="driver-hint" className="sr-only">
          {driverHint}
        </p>

        {!signin && !state.planOpen ? (
          <>
            <button
              type="button"
              id="take"
              className={`computer__handover lgn${idleFade ? " lgnx" : ""}${glassExtra}`}
              data-testid="computer-take-over"
              onClick={onTakeOverPress}
              disabled={signin}
              hidden={userDriving}
            >
              <Icon name="hand" size={18} aria-hidden />
              {pauseLabel}
            </button>
            <button
              type="button"
              id="hand"
              className={`computer__handover lgn${glassExtra}`}
              data-testid="computer-give-back"
              onClick={onGiveBackPress}
              hidden={!userDriving}
            >
              <Icon name="hand" size={18} aria-hidden />
              {resumeLabel}
            </button>
          </>
        ) : null}
      </div>

      <PlanSheet
        open={state.planOpen}
        mission={vm.mission}
        onClose={() => send({ type: "close_plan" })}
        onGoalEdit={(goal) => onGoalEdit?.(goal)}
        onPlanMessage={(input) => onPlanMessage?.(input)}
      />

      {state.closeConfirm ? (
        <div className="computer-confirm" role="alertdialog" aria-modal="true">
          <p className="type-body">{t("computer.closeConfirm")}</p>
          <div className="computer-confirm__actions">
            <button
              type="button"
              className="lg"
              onClick={() => {
                send({ type: "confirm_close" })
                onGiveBack?.()
                finishClose()
              }}
            >
              {t("computer.giveBack")}
            </button>
            <button
              type="button"
              className="lg"
              onClick={() => send({ type: "dismiss_close_confirm" })}
            >
              {t("computer.keepControl")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}