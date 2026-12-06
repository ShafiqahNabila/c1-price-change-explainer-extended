import { z } from 'zod'
import { compareProduct } from '../../lib/costing'
import { getDb } from '../../lib/db'
import { today } from '../../lib/workflow'

const q = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), pending: z.enum(['0', '1']).optional() })

export default defineEventHandler((event) => {
  requireUser(event, ['procurement', 'item_manager', 'admin'])
  const id = getRouterParam(event, 'id') || ''
  const p = q.safeParse(getQuery(event))
  if (!/^\d{1,18}$/.test(id) || !p.success) throw createError({ statusCode: 400, statusMessage: 'Bad product or date' })
  try { return compareProduct(getDb(), id.replace(/^0+/, ''), p.data.date || today(), p.data.pending === '1' ? 'approved+pending' : 'approved') }
  catch (e) { throw createError({ statusCode: 404, statusMessage: (e as Error).message }) }
})
