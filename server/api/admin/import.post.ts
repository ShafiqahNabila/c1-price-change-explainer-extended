// Re-run the legacy import (read only, can be run any time).
import { audit } from '../../lib/audit'
import { getConfig } from '../../lib/config'
import { getDb } from '../../lib/db'
import { runImport } from '../../lib/importer'

export default defineEventHandler((event) => {
  const u = requireUser(event, ['admin'])
  const cfg = getConfig()
  const r = runImport(getDb(), cfg.legacyExportDir, cfg.legacyCompanyDir)
  audit(getDb(), actor(u), 'import.run', { newValue: r, requestId: rid(event) })
  return r
})
