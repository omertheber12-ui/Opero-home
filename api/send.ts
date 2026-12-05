import { handleSend, lazyRoute, productionEnv } from "../src/cloud-house.js"

export const POST = lazyRoute(productionEnv, handleSend)
