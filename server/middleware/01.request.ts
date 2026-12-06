// Request id, structured access log, security headers (PR-11), request size limit and
// API rate limit (PR-10, PR-11).
import { randomUUID } from 'node:crypto'
import { getConfig } from '../lib/config'
import { log } from '../lib/log'

const MAX_BODY = 64 * 1024
const buckets = new Map<string, { n: number, reset: number }>()

function limited(key: string, perMinute: number) {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || b.reset < now) { buckets.set(key, { n: 1, reset: now + 60000 }); return false }
  b.n++
  if (buckets.size > 10000) buckets.clear()
  return b.n > perMinute
}

export default defineEventHandler((event) => {
  const incoming = getRequestHeader(event, 'x-request-id') || ''
  const requestId = /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : randomUUID()
  event.context.requestId = requestId
  const started = Date.now()
  setResponseHeaders(event, {
    'X-Request-Id': requestId,
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  })
  if (getConfig().cookieSecure) setResponseHeader(event, 'Strict-Transport-Security', 'max-age=31536000')
  const path = event.path || ''
  if (path.startsWith('/api/')) {
    setResponseHeader(event, 'Cache-Control', 'no-store')
    const len = Number(getRequestHeader(event, 'content-length') || 0)
    if (len > MAX_BODY) throw createError({ statusCode: 413, statusMessage: 'Request too large.' })
    const ip = getRequestIP(event, { xForwardedFor: true }) || 'unknown'
    const perMin = path.startsWith('/api/auth/login') ? getConfig().loginRatePerMinute : getConfig().apiRatePerMinute
    if (limited(`${ip}:${path.startsWith('/api/auth/login') ? 'login' : 'api'}`, perMin)) {
      setResponseHeader(event, 'Retry-After', 60)
      throw createError({ statusCode: 429, statusMessage: 'Too many requests. Wait a minute and try again.' })
    }
    event.node.res.on('finish', () => {
      log('info', 'request', { requestId, method: event.method, path: path.split('?')[0], status: event.node.res.statusCode, ms: Date.now() - started, user: event.context.user?.id })
    })
  }
})
