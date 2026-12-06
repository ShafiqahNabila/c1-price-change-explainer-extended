// First administrator (SUBMISSION.md 3.3): only while there are no users, and only from the
// computer the system runs on. There is no default password. On an installed system the same
// request also saves the AI key and the legacy folders to the user's settings file.
import { join } from 'node:path'
import { z } from 'zod'
import { createUser, userCount, userCreateSchema } from '../../lib/auth'
import { getConfig, saveSettings, settingsFile } from '../../lib/config'
import { getDb } from '../../lib/db'
import { runImport } from '../../lib/importer'
import { describeFolders } from '../../lib/setup'

const extra = z.object({
  key: z.string().trim().max(300).optional(), model: z.string().trim().max(60).optional(),
  exportDir: z.string().max(500).optional(), companyDir: z.string().max(500).optional(), sample: z.boolean().optional(),
})

export default defineEventHandler(async (event) => {
  const db = getDb()
  if (userCount(db) > 0) throw createError({ statusCode: 409, statusMessage: 'Setup is already complete. Sign in instead.' })
  if (!isLoopback(event) && process.env.NUXT_ALLOW_REMOTE_SETUP !== 'true') {
    throw createError({ statusCode: 403, statusMessage: 'The first administrator can only be created on the server itself (or set NUXT_ADMIN_EMAIL and NUXT_ADMIN_PASSWORD).' })
  }
  const raw = await readBody(event).catch(() => ({}))
  const parsed = userCreateSchema.safeParse(raw)
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: parsed.error.issues[0]?.message || 'Invalid input' })
  if (parsed.data.role !== 'admin') throw createError({ statusCode: 400, statusMessage: 'The first account must be an administrator.' })
  const x = extra.safeParse(raw)
  if (settingsFile() && x.success) {
    const exp = x.data.sample ? join(process.cwd(), 'sample_data', 'exports') : (x.data.exportDir || '')
    const com = x.data.sample ? join(process.cwd(), 'sample_data', 'company_files') : (x.data.companyDir || '')
    const folders = describeFolders(exp, com)
    if (!folders.ok) throw createError({ statusCode: 400, statusMessage: folders.message })
    if (!x.data.key && !getConfig().llmApiKey) throw createError({ statusCode: 400, statusMessage: 'Enter your OpenAI key and press Test key.' })
    saveSettings({ NUXT_LLM_API_KEY: x.data.key || undefined, NUXT_LLM_MODEL: x.data.model || undefined, NUXT_LEGACY_EXPORT_DIR: exp, NUXT_LEGACY_COMPANY_DIR: com })
    runImport(db, exp, com)
  }
  try { return { user: createUser(db, parsed.data, { id: null, email: 'first-run setup' }, rid(event)) } }
  catch (e) { fail(e) }
})
