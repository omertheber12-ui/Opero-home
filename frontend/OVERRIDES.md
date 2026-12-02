# npm `overrides` in `package.json`

Installing `@vitejs/plugin-react` pulled in broken `@babel/*` 7.29.x releases. The overrides pin every listed `@babel/*` package to **7.25.9** so the Vite scaffold builds and tests reliably.