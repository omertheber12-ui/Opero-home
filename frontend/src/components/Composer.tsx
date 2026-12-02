import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react"
import { useI18n } from "../i18n/I18nProvider"
import { useReducedMotion } from "../hooks/useReducedMotion"
import type { ComposerProps } from "../vm/types"
import { Icon } from "./Icon"
import FileChip from "./FileChip"
import VoiceRecorder from "./VoiceRecorder"
import {
  DEFAULT_ACCEPT,
  DEFAULT_MAX_FILES,
  NotImplementedError,
  VOICE_AUTO_STOP_MS,
  deriveComposerPhase,
  rightControl,
  validateFileBatch,
} from "./composerMachine"
import "./Composer.css"

export default function Composer({
  tone,
  placeholder,
  disabled,
  onSend,
  onVoice,
  maxFiles = DEFAULT_MAX_FILES,
  accept = DEFAULT_ACCEPT,
}: ComposerProps) {
  const { t } = useI18n()
  const reducedMotion = useReducedMotion()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const recordStartRef = useRef<number>(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const [text, setText] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [recording, setRecording] = useState(false)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [sending, setSending] = useState(false)
  const [inlineError, setInlineError] = useState<string | null>(null)

  const phase = deriveComposerPhase(text, files.length, recording, sending)
  const control = rightControl(phase, Boolean(disabled))
  const glassClass = tone === "dark" ? "lgd" : "lg"

  const clearRecordingTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const finishVoice = useCallback(
    async (durationMs: number) => {
      clearRecordingTimer()
      setRecording(false)
      const blob = new Blob(chunksRef.current, { type: "audio/webm" })
      chunksRef.current = []
      recorderRef.current = null
      setElapsedMs(0)

      if (!onVoice) {
        setInlineError(t("composer.notImplemented"))
        return
      }
      try {
        await Promise.resolve(onVoice({ blob, durationMs }))
      } catch (err) {
        const message =
          err instanceof NotImplementedError
            ? t("composer.notImplemented")
            : t("composer.sendFailed")
        setInlineError(message)
      }
    },
    [clearRecordingTimer, onVoice, t],
  )

  const startRecording = useCallback(async () => {
    if (disabled) return
    setInlineError(null)
    if (!onVoice) {
      setInlineError(t("composer.notImplemented"))
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setInlineError(t("composer.micDenied"))
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
      }
      recorderRef.current = recorder
      recordStartRef.current = Date.now()
      setElapsedMs(0)
      setRecording(true)
      recorder.start(200)
      clearRecordingTimer()
      timerRef.current = setInterval(() => {
        const elapsed = Date.now() - recordStartRef.current
        setElapsedMs(elapsed)
        if (elapsed >= VOICE_AUTO_STOP_MS) {
          recorderRef.current?.stop()
          void finishVoice(elapsed)
        }
      }, 250)
    } catch {
      setInlineError(t("composer.micDenied"))
    }
  }, [clearRecordingTimer, disabled, finishVoice, onVoice, t])

  const stopRecording = useCallback(() => {
    if (!recorderRef.current || recorderRef.current.state === "inactive") return
    const durationMs = Date.now() - recordStartRef.current
    recorderRef.current.stop()
    void finishVoice(durationMs)
  }, [finishVoice])

  useEffect(() => {
    return () => {
      clearRecordingTimer()
      recorderRef.current?.stop()
    }
  }, [clearRecordingTimer])

  const handleAttach = () => {
    if (disabled) return
    setInlineError(null)
    fileInputRef.current?.click()
  }

  const handleFilesSelected = (selected: FileList | null) => {
    if (!selected?.length) return
    const { accepted, error } = validateFileBatch(files.length, Array.from(selected), maxFiles)
    if (error === "tooMany") {
      setInlineError(t("composer.tooManyFiles"))
      return
    }
    if (error === "tooLarge") {
      setInlineError(t("composer.fileTooLarge"))
      return
    }
    if (accepted.length > 0) {
      setFiles((prev) => [...prev, ...accepted])
    }
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const handleSend = async (event?: FormEvent) => {
    event?.preventDefault()
    if (disabled || sending || recording) return
    if (!text.trim() && files.length === 0) return
    setInlineError(null)
    setSending(true)
    const payload = { text: text.trim(), files: [...files] }
    try {
      await Promise.resolve(onSend(payload))
      setText("")
      setFiles([])
    } catch (err) {
      if (err instanceof NotImplementedError) {
        setInlineError(t("composer.notImplemented"))
      } else {
        setInlineError(t("composer.sendFailed"))
      }
    } finally {
      setSending(false)
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault()
      if (control === "send") void handleSend()
    }
  }

  const shellClass = `composer-shell ${glassClass} composer-shell--${tone}`

  return (
    <div className="composer-root">
      {inlineError ? (
        <p className="composer-error" role="alert">
          {inlineError}
        </p>
      ) : null}
      {files.length > 0 ? (
        <div className="composer-chips">
          {files.map((file, index) => (
            <FileChip
              key={`${file.name}-${index}`}
              name={file.name}
              removeLabel={t("a11y.close")}
              onRemove={() => {
                setFiles((prev) => prev.filter((_, i) => i !== index))
                setInlineError(null)
              }}
            />
          ))}
        </div>
      ) : null}
      <form
        id="composer"
        className={shellClass}
        onSubmit={(e) => void handleSend(e)}
        aria-disabled={disabled || sending}
      >
        <input
          ref={fileInputRef}
          type="file"
          className="composer-file-input"
          accept={accept}
          multiple
          tabIndex={-1}
          aria-hidden
          onChange={(e) => handleFilesSelected(e.target.files)}
        />
        <button
          type="button"
          className="composer-attach"
          aria-label={t("a11y.addDoc")}
          disabled={disabled}
          onClick={handleAttach}
        >
          <Icon name="plus" size={22} />
        </button>
        {recording ? (
          <VoiceRecorder
            label={t("composer.listening")}
            elapsedMs={elapsedMs}
            reducedMotion={reducedMotion}
          />
        ) : (
          <textarea
            id="mission"
            className="composer-field"
            rows={1}
            placeholder={placeholder}
            value={text}
            disabled={disabled || sending}
            onChange={(e) => {
              setText(e.target.value)
              setInlineError(null)
            }}
            onKeyDown={handleKeyDown}
          />
        )}
        {control === "send" ? (
          <button
            id="send"
            type="submit"
            className="composer-action composer-action--round"
            aria-label={t("a11y.send")}
            disabled={sending}
          >
            <span className="sr-only">{t("a11y.send")}</span>
            <Icon name="send" size={18} />
          </button>
        ) : (
          <button
            id="send"
            type="submit"
            className="sr-only"
            tabIndex={-1}
            aria-label={t("a11y.send")}
            disabled={sending}
          >
            {t("a11y.send")}
          </button>
        )}
        {control === "mic" ? (
          <button
            type="button"
            className={`composer-action composer-action--mic${disabled ? " is-disabled" : ""}`}
            aria-label={t("a11y.record")}
            disabled={disabled}
            onClick={() => void startRecording()}
          >
            <Icon name="mic" size={22} />
          </button>
        ) : null}
        {control === "stop" ? (
          <button
            type="button"
            className="composer-action composer-action--round"
            aria-label={t("a11y.stop")}
            onClick={stopRecording}
          >
            <Icon name="close" size={18} />
          </button>
        ) : null}
      </form>
    </div>
  )
}