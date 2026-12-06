// PR-2: state of the app and its database. Public, no data.
import { getDb, MIGRATIONS } from '../lib/db'

export default defineEventHandler((event) => {
  const started = Date.now()
  let database: Record<string, unknown>
  try {
    const db = getDb()
    db.prepare('SELECT 1').get()
    const v = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number }
    const run = db.prepare('SELECT status, finished_at FROM import_runs ORDER BY id DESC LIMIT 1').get() as { status: string, finished_at: string } | undefined
    database = { status: 'ok', schemaVersion: v.v, expectedVersion: Math.max(...MIGRATIONS.map(m => m.version)), lastImport: run || null }
  }
  catch {
    database = { status: 'down' }
  }
  const ok = database.status === 'ok'
  setResponseStatus(event, ok ? 200 : 503)
  return { status: ok ? 'ok' : 'degraded', app: 'price-change-explainer-extended', uptimeSeconds: Math.round(process.uptime()), database, checkedInMs: Date.now() - started, time: new Date().toISOString() }
})
