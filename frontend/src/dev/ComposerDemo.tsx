import { useState } from "react"
import Composer from "../components/Composer"
import { useI18n } from "../i18n/I18nProvider"
import type { Tone } from "../vm/types"
import { NotImplementedError } from "../components/composerMachine"

export default function ComposerDemo() {
  const { t, locale, setLocale } = useI18n()
  const [tone, setTone] = useState<Tone>("light")
  const [disabled, setDisabled] = useState(false)
  const [notImpl, setNotImpl] = useState(false)

  return (
    <div
      style={{
        minHeight: "100dvh",
        padding: 16,
        paddingBottom: 120,
        background: tone === "dark" ? "var(--stage)" : "var(--bg)",
      }}
    >
      <h1 style={{ margin: "0 0 16px", fontSize: 18 }}>Composer demo</h1>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 24 }}>
        <label>
          <input
            type="checkbox"
            checked={disabled}
            onChange={(e) => setDisabled(e.target.checked)}
          />{" "}
          Disabled
        </label>
        <label>
          <input
            type="checkbox"
            checked={notImpl}
            onChange={(e) => setNotImpl(e.target.checked)}
          />{" "}
          NotImplemented handlers
        </label>
        <label>
          Tone{" "}
          <select
            value={tone}
            onChange={(e) => setTone(e.target.value as Tone)}
          >
            <option value="light">light</option>
            <option value="dark">dark</option>
          </select>
        </label>
        <button type="button" onClick={() => setLocale(locale === "en" ? "he" : "en")}>
          {locale === "en" ? "עברית" : "English"}
        </button>
      </div>
      <Composer
        tone={tone}
        placeholder={t("composer.mission")}
        disabled={disabled}
        onSend={
          notImpl
            ? () => Promise.reject(new NotImplementedError())
            : () => Promise.resolve()
        }
        onVoice={
          notImpl
            ? undefined
            : async () => {
                await Promise.resolve()
              }
        }
      />
    </div>
  )
}