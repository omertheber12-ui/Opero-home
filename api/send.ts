import { productionEnv } from "../src/cloud/env.js"
import { handleSend } from "../src/cloud/http.js"

const env = productionEnv()

export function POST(request: Request): Promise<Response> {
  return handleSend(env, request)
}
