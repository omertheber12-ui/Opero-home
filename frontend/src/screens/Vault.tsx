import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { useI18n } from "../i18n/I18nProvider"
import { useHouseSend } from "../vm/HouseProvider.tsx"
import { useFixtures } from "../vm/useFixtures.ts"
import { useSocketState } from "../vm/socketStore.tsx"
import type { VaultField, VaultItem } from "../vm/socketState.ts"
import "./Vault.css"

type Editing = null | "new" | string

function fieldRowsFromItem(item: VaultItem): VaultField[] {
  if (item.fields?.length) return item.fields
  return [{ id: "new-0", label: "", secret: false, value: "" }]
}

export default function Vault() {
  const { t } = useI18n()
  const send = useHouseSend()
  const fixtures = useFixtures()
  const { vaultItems, vaultResult, lastVaultReveal } = useSocketState()
  const [query, setQuery] = useState("")
  const [editing, setEditing] = useState<Editing>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const revealWaiters = useRef(
    new Map<string, (value: string | null) => void>(),
  )

  useEffect(() => {
    if (fixtures || !send) return
    send({ type: "vault_list" })
  }, [fixtures, send])

  useEffect(() => {
    if (!lastVaultReveal) return
    const done = revealWaiters.current.get(lastVaultReveal.key)
    revealWaiters.current.delete(lastVaultReveal.key)
    if (done) done(lastVaultReveal.value)
    setRevealed((prev) => ({
      ...prev,
      [lastVaultReveal.key]: lastVaultReveal.value,
    }))
  }, [lastVaultReveal])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return vaultItems.filter((item) => {
      if (!q) return true
      return (
        String(item.name ?? "")
          .toLowerCase()
          .includes(q) ||
        String(item.website ?? "")
          .toLowerCase()
          .includes(q)
      )
    })
  }, [query, vaultItems])

  const requestReveal = useCallback(
    (itemId: string, fieldId: string) => {
      return new Promise<string | null>((resolve) => {
        const key = `${itemId}/${fieldId}`
        if (revealed[key] != null) {
          resolve(revealed[key])
          return
        }
        revealWaiters.current.set(key, resolve)
        if (!fixtures && send) {
          send({ type: "vault_reveal", id: itemId, fieldId })
        } else {
          revealWaiters.current.delete(key)
          resolve(null)
        }
      })
    },
    [fixtures, revealed, send],
  )

  const onUpsert = (event: FormEvent<HTMLFormElement>, item?: VaultItem) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const name = String(data.get("name") ?? "").trim()
    const website = String(data.get("website") ?? "").trim()
  const labels = String(data.get("fieldLabels") ?? "")
      .split("\n")
      .map((line) => line.trim())
  const secrets = String(data.get("fieldSecrets") ?? "")
      .split("\n")
      .map((line) => line === "1")
    const fields = labels.map((label, index) => ({
      id: item?.fields?.[index]?.id ?? `field-${index}`,
      label,
      secret: secrets[index] ?? false,
      value: item?.fields?.[index]?.value ?? "",
    }))

    if (name && !fixtures && send) {
      send({
        type: "vault_upsert",
        ...(item ? { id: item.id } : {}),
        name,
        website,
        fields,
      })
    }
    setEditing(null)
  }

  const msgClass =
    vaultResult == null
      ? "vault__msg"
      : `vault__msg ${vaultResult.ok ? "vault__msg--ok" : "vault__msg--err"}`

  return (
    <main id="vault" className="vault" data-testid="vault-screen">
      <header className="vault__head">
        <div>
          <h1 className="vault__title">{t("vault.title")}</h1>
          <p className="vault__sub">{t("vault.subline")}</p>
        </div>
        <button
          type="button"
          className="vault__add"
          onClick={() => setEditing("new")}
        >
          {t("vault.addLogin")}
        </button>
      </header>

      <label>
        <span className="sr-only">{t("vault.search")}</span>
        <input
          className="vault__search"
          type="search"
          placeholder={t("vault.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      {vaultResult ? (
        <p className={msgClass} role="status">
          {vaultResult.message}
        </p>
      ) : null}

      <div className="vault__list">
        {editing === "new" ? (
          <VaultEditor
            title={t("vault.newLogin")}
            onCancel={() => setEditing(null)}
            onSubmit={(event) => onUpsert(event)}
          />
        ) : null}
        {shown.length === 0 && editing !== "new" ? (
          <p className="vault__empty">{t("vault.empty")}</p>
        ) : null}
        {shown.map((item) =>
          editing === item.id ? (
            <VaultEditor
              key={item.id}
              title={item.name ?? t("vault.newLogin")}
              item={item}
              onCancel={() => setEditing(null)}
              onSubmit={(event) => onUpsert(event, item)}
            />
          ) : (
            <article key={item.id} className="vault__entry">
              <div className="vault__entry-top">
                <span className="vault__tile" aria-hidden>
                  {(item.name ?? "?").slice(0, 1).toUpperCase()}
                </span>
                <div className="vault__grow">
                  <strong>{item.name}</strong>
                  <div className="vault__site">{item.website}</div>
                </div>
                <button
                  type="button"
                  className="vault__btn"
                  onClick={() => setEditing(item.id)}
                >
                  {t("vault.edit")}
                </button>
                <button
                  type="button"
                  className="vault__btn"
                  aria-label={t("vault.deleteLogin")}
                  onClick={() => setConfirmDeleteId(item.id)}
                >
                  ×
                </button>
              </div>
              <dl className="vault__fields">
                {(item.fields ?? []).map((field) => (
                  <VaultFieldRow
                    key={field.id}
                    field={field}
                    revealed={revealed[`${item.id}/${field.id}`]}
                    onReveal={() => requestReveal(item.id, field.id)}
                  />
                ))}
              </dl>
              {confirmDeleteId === item.id ? (
                <div className="vault__confirm">
                  <span>
                    {t("vault.deleteConfirm", { agent: item.usedBy ?? "Opero" })}
                  </span>
                  <button
                    type="button"
                    className="vault__btn vault__btn--danger"
                    onClick={() => {
                      if (!fixtures && send) {
                        send({ type: "vault_delete", id: item.id })
                      }
                      setConfirmDeleteId(null)
                    }}
                  >
                    {t("vault.deleteLogin")}
                  </button>
                  <button
                    type="button"
                    className="vault__btn"
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    {t("vault.keep")}
                  </button>
                </div>
              ) : null}
            </article>
          ),
        )}
      </div>
    </main>
  )
}

function VaultFieldRow({
  field,
  revealed,
  onReveal,
}: {
  field: VaultField
  revealed?: string
  onReveal: () => Promise<string | null>
}) {
  const { t } = useI18n()
  const [visible, setVisible] = useState(false)
  const [value, setValue] = useState(revealed ?? "••••••••••")

  useEffect(() => {
    if (revealed != null) {
      setValue(revealed)
      setVisible(true)
    }
  }, [revealed])

  return (
    <div className="vault__field-row">
      <dt>{field.label}</dt>
      <dd>
        <span>{field.secret && !visible ? "••••••••••" : value}</span>
        {field.secret ? (
          <button
            type="button"
            className="vault__btn"
            aria-label={visible ? t("vault.hideValue") : t("vault.showValue")}
            onClick={async () => {
              if (visible) {
                setVisible(false)
                setValue("••••••••••")
                return
              }
              const next = await onReveal()
              if (next == null) return
              setValue(next)
              setVisible(true)
            }}
          >
            {visible ? "◒" : "◉"}
          </button>
        ) : null}
      </dd>
    </div>
  )
}

function VaultEditor({
  title,
  item,
  onCancel,
  onSubmit,
}: {
  title: string
  item?: VaultItem
  onCancel: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  const { t } = useI18n()
  const fields = fieldRowsFromItem(item ?? { id: "new" })
  const labels = fields.map((field) => field.label).join("\n")
  const secrets = fields.map((field) => (field.secret ? "1" : "0")).join("\n")

  return (
    <form className="vault__entry vault__form" onSubmit={onSubmit}>
      <h2 className="vault__title">{title}</h2>
      <div className="vault__row">
        <input
          className="vault__input"
          name="name"
          defaultValue={item?.name ?? ""}
          placeholder={t("vault.loginName")}
          aria-label={t("vault.loginName")}
          required
        />
        <input
          className="vault__input"
          name="website"
          defaultValue={item?.website ?? ""}
          placeholder={t("vault.loginWebsite")}
          aria-label={t("vault.loginWebsite")}
        />
      </div>
      <strong>{t("vault.fields")}</strong>
      <textarea
        className="vault__input"
        name="fieldLabels"
        defaultValue={labels}
        rows={Math.max(2, fields.length)}
        aria-label={t("vault.fields")}
      />
      <input type="hidden" name="fieldSecrets" value={secrets} />
      <p className="vault__sub">{t("vault.changesEncrypted")}</p>
      <div className="vault__form-actions">
        <button type="button" className="vault__btn" onClick={onCancel}>
          {t("vault.cancel")}
        </button>
        <button type="submit" className="vault__btn vault__btn--primary">
          {t("vault.saveChanges")}
        </button>
      </div>
    </form>
  )
}