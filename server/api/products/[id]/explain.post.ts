import { z } from 'zod'
import { explain } from '../../../lib/ai'
import { compareProduct } from '../../../lib/costing'
import { getDb } from '../../../lib/db'
import { today } from '../../../lib/workflow'

const schema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), pending: z.boolean().optional() })

export default defineEventHandler(async (event) => {
  const u = requireUser(event, ['procurement', 'item_manager', 'admin'])
  const id = getRouterParam(event, 'id') || ''
  if (!/^\d{1,18}$/.test(id)) throw createError({ statusCode: 400, statusMessage: 'Bad product' })
  const b = await body(event, schema)
  const db = getDb()
  let c
  try { c = compareProduct(db, id.replace(/^0+/, ''), b.date || today(), b.pending ? 'approved+pending' : 'approved') }
  catch (e) { throw createError({ statusCode: 404, statusMessage: (e as Error).message }) }
  return explain(db, c, u.id, rid(event))
})
