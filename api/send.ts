import { productionEnv } from "../src/cloud/env.js"
import { handleSend, lazyRoute } from "../src/cloud/http.js"

export const POST = lazyRoute(productionEnv, handleSend)
