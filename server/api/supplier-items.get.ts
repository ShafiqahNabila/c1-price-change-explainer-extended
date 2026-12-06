// The signed-in supplier's own items and current prices. The vendor comes from the session.
import { getDb } from '../lib/db'
import { currentPrice, itemsForVendor, today } from '../lib/workflow'

export default defineEventHandler((event) => {
  const u = requireUser(event, ['supplier'])
  const db = getDb()
  const d = today()
  return { today: d, items: itemsForVendor(db, u.vendor_id!).map(i => ({ ...i, current: currentPrice(db, u.vendor_id!, i.material, d) })) }
})
