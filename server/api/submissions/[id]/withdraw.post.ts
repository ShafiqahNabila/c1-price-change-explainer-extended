import { getDb } from '../../../lib/db'
import { withdraw } from '../../../lib/workflow'

export default defineEventHandler((event) => {
  const u = requireUser(event, ['supplier'])
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id < 1) throw createError({ statusCode: 400, statusMessage: 'Bad submission id' })
  try { withdraw(getDb(), actor(u), id, rid(event)); return { ok: true } }
  catch (e) { fail(e) }
})
