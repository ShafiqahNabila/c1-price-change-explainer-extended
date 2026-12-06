import { getDb } from '../../../lib/db'
import { decide, decisionSchema } from '../../../lib/workflow'

export default defineEventHandler(async (event) => {
  const u = requireUser(event, ['item_manager'])
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id < 1) throw createError({ statusCode: 400, statusMessage: 'Bad submission id' })
  const d = await body(event, decisionSchema)
  try { return decide(getDb(), actor(u), id, d.decision, d.reason, rid(event)) }
  catch (e) { fail(e) }
})
