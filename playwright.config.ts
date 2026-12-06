import { defineConfig } from '@playwright/test'

// End-to-end test of the main journey against the PRODUCTION build (.output), with the
// sample data, demonstration accounts and the stand-in AI model (no key, no cost).
const PORT = 3100
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60000,
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: 'node .output/server/index.mjs',
    url: `http://127.0.0.1:${PORT}/api/health`,
    timeout: 60000,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT), HOST: '127.0.0.1', NUXT_DATA_DIR: './.data-e2e', NUXT_DEMO_ACCOUNTS: 'true',
      NUXT_LLM_PROVIDER: 'fake', NUXT_LOG_LEVEL: 'warn', NUXT_API_RATE_PER_MINUTE: '5000',
    },
  },
})
