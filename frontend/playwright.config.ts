import { defineConfig } from '@playwright/test'

const DEFAULT_E2E_PORT = 5187
const requestedPort = Number(process.env.SPRITEBOOK_E2E_PORT)
const port = Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort < 65536 ? requestedPort : DEFAULT_E2E_PORT
const baseURL = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    baseURL,
    channel: process.env.SPRITEBOOK_E2E_BROWSER_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
  },
})
