import { getDb } from '../lib/db'

export default defineEventHandler((event) => {
  const u = requireUser(event)
  return getDb().prepare('SELECT id, at, message FROM notifications WHERE user_id = ? OR role = ? ORDER BY id DESC LIMIT 20').all(u.id, u.role)
})
