import { getDb } from '../lib/db'

export default defineEventHandler((event) => {
  requireUser(event, ['procurement', 'item_manager', 'admin'])
  return getDb().prepare(`SELECT c.product, c.product_description AS description, COUNT(*) AS items, MAX(c.costing_date) AS costing_date,
    EXISTS (SELECT 1 FROM old_bom o WHERE o.product = c.product) AS has_old_bom FROM costed_bom c GROUP BY c.product ORDER BY c.product`).all()
})
