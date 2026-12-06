// Approved prices as a file for the item manager to enter into SAP (we cannot write to SAP).
import { getDb } from '../../lib/db'
import { exportForSap, today } from '../../lib/workflow'

export default defineEventHandler((event) => {
  const u = requireUser(event, ['item_manager'])
  const all = getQuery(event).all === '1'
  const r = exportForSap(getDb(), actor(u), !all, rid(event))
  setResponseHeaders(event, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="approved_prices_for_SAP_${today()}.csv"` })
  return r.csv
})
