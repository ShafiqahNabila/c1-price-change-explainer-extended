// On start: open the database and run migrations, import the legacy files if the legacy
// tables are empty (or NUXT_IMPORT_ON_START=true), create the first administrator from the
// environment if there are no users, and close the database cleanly on shutdown (PR-2).
import { createUser, userCount, userCreateSchema } from '../lib/auth'
import { getConfig } from '../lib/config'
import { closeDb, getDb } from '../lib/db'
import { runImport } from '../lib/importer'
import { log } from '../lib/log'
import { seedDemoAccounts } from '../lib/demo'

export default defineNitroPlugin((nitro) => {
  const cfg = getConfig()
  const db = getDb()
  log('info', 'startup', { dataDir: cfg.dataDir, node: process.version })
  const empty = (db.prepare('SELECT COUNT(*) AS n FROM costed_bom').get() as { n: number }).n === 0
  if (cfg.importOnStart || empty) {
    const r = runImport(db, cfg.legacyExportDir, cfg.legacyCompanyDir)
    log(r.status === 'ok' ? 'info' : 'error', 'import', { ...r })
  }
  if (userCount(db) === 0 && cfg.adminEmail && cfg.adminPassword) {
    const parsed = userCreateSchema.safeParse({ email: cfg.adminEmail, name: cfg.adminName, role: 'admin', password: cfg.adminPassword })
    if (parsed.success) {
      createUser(db, parsed.data, { id: null, email: 'system' })
      log('info', 'first administrator created from environment', { admin: cfg.adminEmail.replace(/(.).*@/, '$1***@') })
    }
    else log('error', 'NUXT_ADMIN_PASSWORD is too weak; no administrator created', { issues: parsed.error.issues.map(i => i.message) })
  }
  if (cfg.demoAccounts) seedDemoAccounts(db)
  nitro.hooks.hook('close', () => {
    closeDb()
    log('info', 'shutdown: database closed')
  })
})
