import { getDb } from '../lib/db'
import { submissionSchema, submit } from '../lib/workflow'

export default defineEventHandler(async (event) => {
  const u = requireUser(event, ['supplier'])
  const input = await body(event, submissionSchema)
  try {
    setResponseStatus(event, 201)
    return submit(getDb(), actor(u), input, rid(event))
  }
  catch (e) { fail(e) }
})
