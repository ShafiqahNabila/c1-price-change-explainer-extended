// Suppliers see only their own submissions; the item manager, procurement and admin see all.
import { z } from 'zod'
import { getDb } from '../lib/db'
import { listSubmissions } from '../lib/workflow'

const q = z.object({ status: z.enum(['pending', 'approved', 'rejected', 'withdrawn']).optional() })

export default defineEventHandler((event) => {
  const u = requireUser(event)
  const parsed = q.safeParse(getQuery(event))
  if (!parsed.success) throw createError({ statusCode: 400, statusMessage: 'Unknown status' })
  return listSubmissions(getDb(), { vendorId: u.role === 'supplier' ? u.vendor_id! : undefined, status: parsed.data.status })
})
