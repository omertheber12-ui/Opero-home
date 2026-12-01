import { productionEnv } from "../src/cloud/env.js"
import { handleEvents, lazyRoute } from "../src/cloud/http.js"

export const GET = lazyRoute(productionEnv, handleEvents)
