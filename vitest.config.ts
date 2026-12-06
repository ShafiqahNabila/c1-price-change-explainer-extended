import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    testTimeout: 30000,
    env: { NUXT_LLM_PROVIDER: 'fake', NUXT_LOG_LEVEL: 'error' },
  },
})
