import { sameCode } from "../chat/access.js"

/**
 * True only for `Authorization: Bearer <code>` with the deployment's code. Fails closed when
 * the deployment has no code. Never reads the query string, and never logs the header.
 */
export function bearerOk(request: Request, accessCode: string | undefined): boolean {
  if (!accessCode) return false
  const header = request.headers.get("authorization") ?? ""
  const code = header.startsWith("Bearer ") ? header.slice(7).trim() : ""
  if (!code) return false
  return sameCode(code, accessCode)
}
