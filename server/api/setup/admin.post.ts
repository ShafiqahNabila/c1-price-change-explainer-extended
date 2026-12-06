// First administrator (SUBMISSION.md 3.3): only while there are no users, and only from the
// computer the system runs on. There is no default password.
import { createUser, userCount, userCreateSchema } from '../../lib/auth'
import { getDb } from '../../lib/db'

export default defineEventHandler(async (event) => {
  const db = getDb()
  if (userCount(db) > 0) throw createError({ statusCode: 409, statusMessage: 'Setup is already complete. Sign in instead.' })
  if (!isLoopback(event) && process.env.NUXT_ALLOW_REMOTE_SETUP !== 'true') {
    throw createError({ statusCode: 403, statusMessage: 'The first administrator can only be created on the server itself (or set NUXT_ADMIN_EMAIL and NUXT_ADMIN_PASSWORD).' })
  }
  const input = await body(event, userCreateSchema)
  if (input.role !== 'admin') throw createError({ statusCode: 400, statusMessage: 'The first account must be an administrator.' })
  try { return { user: createUser(db, input, { id: null, email: 'first-run setup' }, rid(event)) } }
  catch (e) { fail(e) }
})
