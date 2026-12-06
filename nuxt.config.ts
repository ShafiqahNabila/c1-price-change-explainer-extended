// Nuxt configuration. Private settings live under runtimeConfig (server only, never sent to
// the browser) and are set with NUXT_* environment variables; see .env.example.
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },
  css: ['~/assets/main.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Supplier price portal',
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }, { name: 'description', content: 'Supplier price submissions and price change explanations' }],
    },
  },
  runtimeConfig: {
    dataDir: './.data',
    legacyExportDir: './sample_data/exports',
    legacyCompanyDir: './sample_data/company_files',
    importOnStart: 'true',
    sessionSecret: '',
    sessionHours: '8',
    cookieSecure: 'false',
    flagChangePct: '30',
    businessTz: 'Asia/Kuala_Lumpur',
    adminEmail: '',
    adminPassword: '',
    adminName: 'Administrator',
    demoAccounts: 'false',
    llmProvider: 'openai',
    llmApiKey: '',
    llmModel: 'gpt-5-mini',
    llmBaseUrl: 'https://api.openai.com/v1',
    llmTimeoutMs: '25000',
    aiUserHourlyLimit: '20',
    aiDailyCostCapUsd: '2',
    public: {},
  },
  nitro: {
    preset: 'node-server',
    externals: { external: ['better-sqlite3'] },
  },
  typescript: { strict: true, typeCheck: false },
})
