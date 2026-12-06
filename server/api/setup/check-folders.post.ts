// First-run page: says in plain words what is in the two folders. Local only, setup only.
import { join } from 'node:path'
import { z } from 'zod'
import { userCount } from '../../lib/auth'
import { getDb } from '../../lib/db'
import { describeFolders } from '../../lib/setup'

const schema = z.object({ exportDir: z.string().max(500).optional(), companyDir: z.string().max(500).optional(), sample: z.boolean().optional() })

export default defineEventHandler(async (event) => {
  if (userCount(getDb()) > 0 || !isLoopback(event)) throw createError({ statusCode: 403, statusMessage: 'Only during first-time setup on this computer.' })
  const b = await body(event, schema)
  if (b.sample) return describeFolders(join(process.cwd(), 'sample_data', 'exports'), join(process.cwd(), 'sample_data', 'company_files'))
  return describeFolders(b.exportDir || '', b.companyDir || '')
})
