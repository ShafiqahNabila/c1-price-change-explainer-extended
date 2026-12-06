import { getDb } from '../../lib/db'

export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  return getDb().prepare(`SELECT u.id, u.email, u.name, u.role, u.vendor_id, v.name AS vendor_name, u.disabled, u.locked_until, u.created_at
    FROM users u LEFT JOIN vendors v ON v.vendor_id = u.vendor_id ORDER BY u.role, u.email`).all()
})
