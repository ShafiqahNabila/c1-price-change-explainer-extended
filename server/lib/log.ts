// Structured logs to the console (PR-2): one JSON object per line, with the request id.
// Never log passwords, keys, cookies or supplier contact details.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const
type Level = keyof typeof LEVELS
const SECRET_KEYS = /^(password|pass|token|secret|apikey|api_key|key|cookie|authorization|csrf|session|email)$/i

function scrub(v: unknown): unknown {
  if (!v || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(scrub)
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, SECRET_KEYS.test(k) ? '[redacted]' : scrub(x)]))
}

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  const min = LEVELS[(process.env.NUXT_LOG_LEVEL as Level) || 'info'] ?? 20
  if (LEVELS[level] < min) return
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...(scrub(fields) as object) })
  if (level === 'error' || level === 'warn') console.error(line)
  else console.log(line)
}
