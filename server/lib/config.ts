// All settings come from environment variables (PR-1). Names start with NUXT_ so that
// Nuxt's runtimeConfig picks them up too; the server code reads them here, in one place.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

// One settings loader for everyone: environment variables first (Docker, developers), then the
// installed system's settings.json (NUXT_SETTINGS_FILE, written by the first-run page).
// The setting names are the same in both places and in .env.example.
export const FILE_SETTINGS = ['NUXT_LLM_API_KEY', 'NUXT_LLM_MODEL', 'NUXT_LEGACY_EXPORT_DIR', 'NUXT_LEGACY_COMPANY_DIR'] as const
let cache: { file: string, mtime: number, data: Record<string, string> } | null = null

export function settingsFile(): string | null {
  return process.env.NUXT_SETTINGS_FILE || null
}

function fileSettings(): Record<string, string> {
  const f = settingsFile()
  if (!f || !existsSync(f)) return {}
  const mtime = statSync(f).mtimeMs
  if (cache && cache.file === f && cache.mtime === mtime) return cache.data
  try {
    const raw = JSON.parse(readFileSync(f, 'utf8')) as Record<string, unknown>
    const data = Object.fromEntries(Object.entries(raw).filter(([k, v]) => (FILE_SETTINGS as readonly string[]).includes(k) && typeof v === 'string')) as Record<string, string>
    cache = { file: f, mtime, data }
    return data
  }
  catch { return {} }
}

export function saveSettings(values: Partial<Record<typeof FILE_SETTINGS[number], string>>) {
  const f = settingsFile()
  if (!f) throw new Error('This installation has no settings file (NUXT_SETTINGS_FILE); use environment variables.')
  mkdirSync(dirname(f), { recursive: true })
  const next = { ...fileSettings(), ...Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)) }
  writeFileSync(`${f}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 })
  renameSync(`${f}.tmp`, f)
  cache = null
}

function env(name: string, fallback = ''): string {
  const v = process.env[name]
  if (v !== undefined && v !== '') return v
  const f = fileSettings()[name]
  return f === undefined || f === '' ? fallback : f
}

function num(name: string, fallback: number): number {
  const v = Number(env(name, String(fallback)))
  return Number.isFinite(v) ? v : fallback
}

export function getConfig() {
  return {
    dataDir: resolve(env('NUXT_DATA_DIR', './.data')),
    legacyExportDir: env('NUXT_LEGACY_EXPORT_DIR', './sample_data/exports'),
    legacyCompanyDir: env('NUXT_LEGACY_COMPANY_DIR', './sample_data/company_files'),
    importOnStart: env('NUXT_IMPORT_ON_START', 'true') === 'true',
    sessionSecret: env('NUXT_SESSION_SECRET'),
    sessionHours: num('NUXT_SESSION_HOURS', 8),
    cookieSecure: env('NUXT_COOKIE_SECURE', 'false') === 'true',
    loginMaxFailures: num('NUXT_LOGIN_MAX_FAILURES', 5),
    lockMinutes: num('NUXT_LOCK_MINUTES', 15),
    apiRatePerMinute: num('NUXT_API_RATE_PER_MINUTE', 300),
    loginRatePerMinute: num('NUXT_LOGIN_RATE_PER_MINUTE', 30),
    flagChangePct: num('NUXT_FLAG_CHANGE_PCT', 30),
    businessTz: env('NUXT_BUSINESS_TZ', 'Asia/Kuala_Lumpur'),
    adminEmail: env('NUXT_ADMIN_EMAIL'),
    adminPassword: env('NUXT_ADMIN_PASSWORD'),
    adminName: env('NUXT_ADMIN_NAME', 'Administrator'),
    demoAccounts: env('NUXT_DEMO_ACCOUNTS', 'false') === 'true',
    llmProvider: env('NUXT_LLM_PROVIDER', 'openai'),
    llmApiKey: env('NUXT_LLM_API_KEY'),
    llmModel: env('NUXT_LLM_MODEL', 'gpt-5-mini'),
    llmBaseUrl: env('NUXT_LLM_BASE_URL', 'https://api.openai.com/v1'),
    llmTimeoutMs: num('NUXT_LLM_TIMEOUT_MS', 25000),
    aiUserHourlyLimit: num('NUXT_AI_USER_HOURLY_LIMIT', 20),
    aiDailyCostCapUsd: num('NUXT_AI_DAILY_COST_CAP_USD', 2),
    logLevel: env('NUXT_LOG_LEVEL', 'info'),
  }
}

export type AppConfig = ReturnType<typeof getConfig>
