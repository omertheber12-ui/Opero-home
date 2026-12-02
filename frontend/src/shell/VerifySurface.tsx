/** Stable verify-opero DOM ids that the React shell still owes the harness. */
export default function VerifySurface({
  missionText = "—",
  thinking = null,
}: {
  missionText?: string
  thinking?: string | null
}) {
  return (
    <div className="sr-only" data-testid="verify-surface">
      <span id="mission-text">{missionText}</span>
      <input id="end" defaultValue="" readOnly tabIndex={-1} aria-hidden="true" />
      <div id="steps" />
      <div id="screen-idle" className="hidden">
        <span id="idle-text">The house computer wakes when a mission starts</span>
      </div>
      {thinking != null ? <span id="thinking">{thinking}</span> : null}
      <button type="button" id="dock-open" tabIndex={-1}>
        Open your agent
      </button>
    </div>
  )
}
