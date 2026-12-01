export type CloudLogLevel = "error" | "warn" | "info"

export type CloudLogInput = {
  level: CloudLogLevel
  where: string
  message: string
  err?: unknown
  fields?: Record<string, unknown>
}

const BODY_KEYS = new Set(["body", "event", "mission", "payload", "snapshot", "screen"])

const SENSITIVE_RE =
  /^(password|passwd|secret|token|apikey|api_key|authorization|credential|vault|value|image|signingkey|signing_key|connecturl|connect_url|xai|browserbase)/i

function looksLikeBase64(value: string): boolean {
  if (value.length < 80) return false
  return /^[A-Za-z0-9+/=\s]+$/.test(value) && value.replace(/\s/g, "").length >= 80
}

function isSensitiveKey(key: string): boolean {
  if (BODY_KEYS.has(key)) return true
  return SENSITIVE_RE.test(key)
}

export function redactForCloudLog(value: unknown): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === "string") {
    return looksLikeBase64(value) ? "[redacted]" : value
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactForCloudLog(item))
  }
  if (typeof value !== "object") return value

  const out: Record<string, unknown> = {}
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveKey(key)) continue
    out[key] = redactForCloudLog(raw)
  }
  return out
}

function errText(err: unknown): string {
  if (err instanceof Error) return err.message
  return String(err)
}

export function logCloud(input: CloudLogInput): void {
  const payload: Record<string, unknown> = {
    level: input.level,
    where: input.where,
    message: input.message,
  }
  if (input.err !== undefined) payload.err = errText(input.err)
  if (input.fields) {
    const redacted = redactForCloudLog(input.fields)
    if (redacted && typeof redacted === "object" && !Array.isArray(redacted)) {
      Object.assign(payload, redacted as Record<string, unknown>)
    }
  }
  const line = JSON.stringify(payload)
  switch (input.level) {
    case "error":
      console.error(line)
      break
    case "warn":
      console.warn(line)
      break
    case "info":
      console.info(line)
      break
    default: {
      const _exhaustive: never = input.level
      console.error(line)
      void _exhaustive
    }
  }
}