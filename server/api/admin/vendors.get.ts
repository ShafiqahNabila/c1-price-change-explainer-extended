import { getDb } from '../../lib/db'

export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  return getDb().prepare('SELECT vendor_id, name, country, currency FROM vendors ORDER BY name').all()
})
