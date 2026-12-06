import { createUser, userCreateSchema } from '../../lib/auth'
import { getDb } from '../../lib/db'

export default defineEventHandler(async (event) => {
  const u = requireUser(event, ['admin'])
  const input = await body(event, userCreateSchema)
  try {
    setResponseStatus(event, 201)
    return createUser(getDb(), input, actor(u), rid(event))
  }
  catch (e) { fail(e) }
})
