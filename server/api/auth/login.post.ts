import { z } from 'zod'
import { login } from '../../lib/auth'
import { getDb } from '../../lib/db'

const schema = z.object({ email: z.string().trim().max(200), password: z.string().max(200) })

export default defineEventHandler(async (event) => {
  const { email, password } = await body(event, schema)
  const r = login(getDb(), email, password, rid(event))
  if (!r.ok) throw createError({ statusCode: r.locked ? 423 : 401, statusMessage: r.message })
  setCookie(event, SESSION_COOKIE, r.token, sessionCookieOptions())
  return { user: r.user, csrf: r.csrf }
})
