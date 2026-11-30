import { productionEnv } from "../src/cloud/env.js"
import { handleEvents } from "../src/cloud/http.js"

const env = productionEnv()

export function GET(request: Request): Promise<Response> {
  return handleEvents(env, request)
}
