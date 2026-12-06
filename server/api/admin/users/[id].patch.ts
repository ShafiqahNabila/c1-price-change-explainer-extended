import { z } from 'zod'
import { passwordSchema, resetPassword, setDisabled } from '../../../lib/auth'
import { getDb } from '../../../lib/db'

const schema = z.object({ disabled: z.boolean().optional(), password: passwordSchema.optional() })

export default defineEventHandler(async (event) => {
  const u = requireUser(event, ['admin'])
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id < 1) throw createError({ statusCode: 400, statusMessage: 'Bad user id' })
  const b = await body(event, schema)
  try {
    if (b.disabled !== undefined) setDisabled(getDb(), id, b.disabled, actor(u), rid(event))
    if (b.password) resetPassword(getDb(), id, b.password, actor(u), rid(event))
    return { ok: true }
  }
  catch (e) { fail(e) }
})
