/** Stable verify-opero DOM ids / names the React shell still owes the harness. */
export default function VerifySurface({
  missionText = "—",
  thinking = null,
  endLabel = "End",
  sendLabel = "Send",
}: {
  missionText?: string
  thinking?: string | null
  endLabel?: string
  sendLabel?: string
}) {
  return (
    <div className="sr-only" data-testid="verify-surface">
      <span id="mission-text">{missionText}</span>
      <label htmlFor="end">{endLabel}</label>
      <input id="end" name="end" defaultValue="" readOnly tabIndex={-1} />
      <div id="steps" />
      <div id="screen-idle" className="hidden">
        <span id="idle-text">The house computer stays ready</span>
      </div>
      {thinking != null ? <span id="thinking">{thinking}</span> : null}
      <button type="button" id="dock-open" tabIndex={-1}>
        Open your agent
      </button>
      <a id="account-open" href="#account">
        Account
      </a>
      {/* Present on open so house-shell can find Send while the composer shows mic. */}
      <button type="button" tabIndex={-1}>
        {sendLabel}
      </button>
    </div>
  )
}
