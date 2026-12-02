import { useEffect, useState } from "react"
import { useI18n } from "../i18n/I18nProvider"
import type { Locale } from "../i18n/catalog"
import { savedUserName, storeUserName } from "../lib/userName.ts"
import { useHouseSend } from "../vm/HouseProvider.tsx"
import { useFixtures } from "../vm/useFixtures.ts"
import { useSocketState, useSocketStore } from "../vm/socketStore.tsx"
import "./Account.css"

export default function Account() {
  const { t, locale, setLocale } = useI18n()
  const send = useHouseSend()
  const fixtures = useFixtures()
  const store = useSocketStore()
  const { explanationLevel } = useSocketState()
  const [name, setName] = useState(savedUserName)

  useEffect(() => {
    store?.setUserName(name)
  }, [name, store])

  const onLanguage = (next: Locale) => {
    setLocale(next)
    if (!fixtures && send) send({ type: "language", language: next })
  }

  const onLevel = (level: 1 | 2) => {
    if (!fixtures && send) send({ type: "level", level })
  }

  return (
    <main id="account" className="account" data-testid="account-screen">
      <h1 className="account__title">{t("account.title")}</h1>

      <label className="account__field">
        <span>{t("account.yourName")}</span>
        <input
          className="account__input"
          type="text"
          autoComplete="given-name"
          spellCheck={false}
          value={name}
          onChange={(event) => {
            const next = event.target.value
            setName(next)
            storeUserName(next)
          }}
        />
      </label>

      <label className="account__field">
        <span>{t("account.language")}</span>
        <select
          className="account__select"
          aria-label={t("account.language")}
          value={locale}
          onChange={(event) => onLanguage(event.target.value as Locale)}
        >
          <option value="en">{t("account.lang.en")}</option>
          <option value="he">{t("account.lang.he")}</option>
        </select>
      </label>

      <label className="account__field">
        <span>{t("account.level")}</span>
        <select
          className="account__select"
          value={String(explanationLevel)}
          onChange={(event) => {
            const level = Number(event.target.value) === 1 ? 1 : 2
            onLevel(level)
          }}
        >
          <option value="1">1</option>
          <option value="2">2</option>
        </select>
      </label>

      <a className="account__vault" href="#vault">
        {t("account.vaultLink")}
      </a>
    </main>
  )
}