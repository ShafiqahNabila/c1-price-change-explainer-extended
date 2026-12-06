import { publicUser, sessionUser, userCount } from '../../lib/auth'
import { getDb } from '../../lib/db'

export default defineEventHandler((event) => {
  const db = getDb()
  const s = sessionUser(db, getCookie(event, SESSION_COOKIE))
  if (!s) return { user: null, csrf: null, needsSetup: userCount(db) === 0 }
  return { user: publicUser(db, s.user), csrf: s.csrf, needsSetup: false }
})
