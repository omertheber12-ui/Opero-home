import { HOUSE_HEALTH } from "../src/config.js"

export function GET(): Response {
  return Response.json(HOUSE_HEALTH)
}
