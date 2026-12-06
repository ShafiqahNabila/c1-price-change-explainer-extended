// Every server route calls requireUser (PR-7): it checks who is signed in, their role, and
// for changes the CSRF token. A supplier's vendor id always comes from the session, never
// from the request, so a supplier cannot ask for another supplier's data.
import type { H3Event } from 'h3'
import type { ZodTypeAny, z } from 'zod'
import { sessionUser, type Role, type User } from '../lib/auth'
import { getConfig } from '../lib/config'
import { getDb } from '../lib/db'
import { WorkflowError } from '../lib/workflow'

export const SESSION_COOKIE = 'pce_session'

export function requireUser(event: H3Event, roles?: Role[]): User {
  const s = sessionUser(getDb(), getCookie(event, SESSION_COOKIE))
  if (!s) throw createError({ statusCode: 401, statusMessage: 'Please sign in.' })
  const method = event.method.toUpperCase()
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && getRequestHeader(event, 'x-csrf-token') !== s.csrf) {
    throw createError({ statusCode: 403, statusMessage: 'Your session expired. Reload the page.' })
  }
  if (roles && !roles.includes(s.user.role)) throw createError({ statusCode: 403, statusMessage: 'You do not have access to this.' })
  event.context.user = s.user
  return s.user
}

export async function body<T extends ZodTypeAny>(event: H3Event, schema: T): Promise<z.infer<T>> {
  const raw = await readBody(event).catch(() => null)
  const r = schema.safeParse(raw ?? {})
  if (!r.success) {
    const first = r.error.issues[0]
    throw createError({ statusCode: 400, statusMessage: first ? first.message : 'Invalid input', data: { issues: r.error.issues.map(i => ({ path: i.path.join('.'), message: i.message })) } })
  }
  return r.data
}

export function fail(e: unknown): never {
  if (e instanceof WorkflowError) throw createError({ statusCode: e.status, statusMessage: e.message })
  if (e && typeof e === 'object' && 'issues' in e) throw createError({ statusCode: 400, statusMessage: (e as { issues: { message: string }[] }).issues[0]?.message || 'Invalid input' })
  if (e instanceof Error && /UNIQUE constraint/.test(e.message)) throw createError({ statusCode: 409, statusMessage: 'That already exists.' })
  if (e instanceof Error && !('statusCode' in e)) throw createError({ statusCode: 400, statusMessage: e.message })
  throw e
}

export function actor(u: User) {
  return { id: u.id, email: u.email, vendor_id: u.vendor_id }
}

export function rid(event: H3Event): string {
  return String(event.context.requestId || '')
}

export function sessionCookieOptions() {
  const cfg = getConfig()
  return { httpOnly: true, sameSite: 'strict' as const, secure: cfg.cookieSecure, path: '/', maxAge: cfg.sessionHours * 3600 }
}

export function isLoopback(event: H3Event) {
  const ip = getRequestIP(event) || ''
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1'
}
