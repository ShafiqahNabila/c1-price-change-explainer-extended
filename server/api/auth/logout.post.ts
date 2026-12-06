import { audit } from '../../lib/audit'
import { logout } from '../../lib/auth'
import { getDb } from '../../lib/db'

export default defineEventHandler((event) => {
  const u = requireUser(event)
  logout(getDb(), getCookie(event, SESSION_COOKIE))
  audit(getDb(), actor(u), 'logout', { requestId: rid(event) })
  deleteCookie(event, SESSION_COOKIE, { path: '/' })
  return { ok: true }
})
