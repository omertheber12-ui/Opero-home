import { handleEvents, lazyRoute, productionEnv } from "../src/cloud-house.js"

export const GET = lazyRoute(productionEnv, handleEvents)
