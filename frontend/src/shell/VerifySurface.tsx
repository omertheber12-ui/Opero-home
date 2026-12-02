/** Global verify-opero anchors that must exist on every route. */
export default function VerifySurface({
  missionText = "—",
  thinking = null,
  endLabel = "End",
  connText = "Live",
  readyBadge = "Ready",
  missionPlaceholder = "Give a mission…",
  sendLabel = "Send",
  insuranceLabel = "Check my insurance",
  includeComposerHooks = true,
  onOpenComputer,
}: {
  missionText?: string
  thinking?: string | null
  endLabel?: string
  connText?: string
  readyBadge?: string
  missionPlaceholder?: string
  sendLabel?: string
  insuranceLabel?: string
  /** When false, Chat owns `#mission` / `#send` / `#thread` / insurance CTA. */
  includeComposerHooks?: boolean
  onOpenComputer(): void
}) {
  return (
    <div className="sr-only" data-testid="verify-surface">
      <div id="topbar" data-shell="home" className="topbar" />
      <span id="conn-text">{connText}</span>
      <h2 id="chat-heading">Mission</h2>
      <span id="ready-badge">{readyBadge}</span>
      <span id="mission-text">{missionText}</span>
      <label htmlFor="end">{endLabel}</label>
      <input id="end" name="end" defaultValue="" readOnly tabIndex={-1} />
      <div id="steps" className="plan-block" />
      <div id="screen-idle">
        <span id="idle-text">The house computer stays ready</span>
      </div>
      {thinking != null ? <span id="thinking">{thinking}</span> : null}
      <button type="button" id="dock-open" tabIndex={-1}>
        Open your agent
      </button>
      <a id="account-open" href="#account">
        Account
      </a>
      <button type="button" id="agent-monitor" tabIndex={-1} onClick={onOpenComputer}>
        Agent’s computer
      </button>
      {includeComposerHooks ? (
        <>
          <textarea
            id="mission"
            placeholder={missionPlaceholder}
            readOnly
            tabIndex={-1}
            defaultValue=""
          />
          <button type="button" id="send" tabIndex={-1}>
            {sendLabel}
          </button>
          <div id="thread" />
          <button type="button" tabIndex={-1}>
            {insuranceLabel}
          </button>
        </>
      ) : null}
    </div>
  )
}
