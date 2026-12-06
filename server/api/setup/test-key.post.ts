// First-run page: one tiny request (list models, no tokens charged). Local only, setup only.
import { z } from 'zod'
import { userCount } from '../../lib/auth'
import { getConfig } from '../../lib/config'
import { getDb } from '../../lib/db'

const schema = z.object({ key: z.string().trim().min(10).max(300), model: z.string().trim().max(60).optional() })

export default defineEventHandler(async (event) => {
  if (userCount(getDb()) > 0 || !isLoopback(event)) throw createError({ statusCode: 403, statusMessage: 'Only during first-time setup on this computer.' })
  const b = await body(event, schema)
  try {
    const r = await fetch(`${getConfig().llmBaseUrl}/models`, { headers: { Authorization: `Bearer ${b.key}` }, signal: AbortSignal.timeout(15000) })
    if (r.status === 401) return { ok: false, message: 'The AI service rejected this key. Check that you copied all of it.' }
    if (r.status === 429) return { ok: false, message: 'The key works but the account has no credit or is rate limited.' }
    if (!r.ok) return { ok: false, message: `The AI service answered ${r.status}.` }
    const ids = ((await r.json()) as { data?: { id: string }[] }).data?.map(m => m.id) || []
    const model = b.model || getConfig().llmModel
    return { ok: true, message: ids.length && !ids.includes(model) ? `Key works, but model ${model} is not available to it; choose another under Advanced.` : 'Key works.' }
  }
  catch {
    return { ok: false, message: 'Could not reach the AI service. Check the internet connection.' }
  }
})
