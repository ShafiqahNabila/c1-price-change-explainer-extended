import { getDb } from '../../lib/db'
import { verifyAgainstSap } from '../../lib/costing'

export default defineEventHandler((event) => {
  requireUser(event, ['admin', 'item_manager'])
  const db = getDb()
  const run = db.prepare('SELECT * FROM import_runs ORDER BY id DESC LIMIT 1').get() as { id: number } | undefined
  const issues = run ? db.prepare('SELECT kind, detail, source FROM import_issues WHERE run_id = ? ORDER BY kind, id').all(run.id) : []
  const products = (db.prepare('SELECT DISTINCT product FROM costed_bom ORDER BY product').all() as { product: string }[]).map(p => verifyAgainstSap(db, p.product))
  return { run, issues, verification: products }
})
