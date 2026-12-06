import { z } from 'zod'
import { getDb } from '../../lib/db'

const q = z.object({ limit: z.coerce.number().int().min(1).max(1000).default(200), action: z.string().max(60).optional() })

export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  const p = q.safeParse(getQuery(event))
  if (!p.success) throw createError({ statusCode: 400, statusMessage: 'Bad query' })
  const where = p.data.action ? 'WHERE action LIKE ?' : ''
  const args = p.data.action ? [`${p.data.action}%`, p.data.limit] : [p.data.limit]
  return getDb().prepare(`SELECT id, at, actor_email, action, entity, entity_id, old_value, new_value, reason, request_id FROM audit_log ${where} ORDER BY id DESC LIMIT ?`).all(...args)
})
