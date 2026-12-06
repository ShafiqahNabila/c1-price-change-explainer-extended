import { userCount } from '../../lib/auth'
import { getConfig, settingsFile } from '../../lib/config'
import { getDb } from '../../lib/db'

export default defineEventHandler((event) => {
  const db = getDb()
  const needsSetup = userCount(db) === 0
  const cfg = getConfig()
  return {
    needsSetup,
    installed: !!settingsFile(),
    local: isLoopback(event),
    keySet: !!cfg.llmApiKey,
    model: cfg.llmModel,
    keyHint: cfg.llmApiKey ? `••••${cfg.llmApiKey.slice(-4)}` : null,
  }
})
