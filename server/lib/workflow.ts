// Submission workflow (PR-8): pending -> approved | rejected (with the item manager's reason)
// | withdrawn. An approved price takes effect on its effective date. Double submissions are
// refused, large changes are flagged, everything is audited, nothing is overwritten.
import Decimal from 'decimal.js'
import { z } from 'zod'
import { audit } from './audit'
import { getConfig } from './config'
import { type DB, nowIso } from './db'
import { supplierPrices } from './costing'

export const CURRENCIES = ['MYR', 'USD', 'EUR', 'CNY'] as const

/** Business dates are calendar dates in the company's time zone (Asia/Kuala_Lumpur by default). */
export function today(tz = getConfig().businessTz): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export const submissionSchema = z.object({
  material: z.string().trim().regex(/^\d{1,18}$/, 'Choose an item'),
  price: z.string().trim().regex(/^\d{1,9}(\.\d{1,6})?$/, 'Price must be a number with at most 6 decimals, for example 12.50')
    .refine(p => !/^\d{1,9}(\.\d{1,6})?$/.test(p) || new Decimal(p).gt(0), 'Price must be more than zero'),
  currency: z.enum(CURRENCIES),
  per: z.coerce.number().refine(n => [1, 100, 1000].includes(n), 'Price per must be 1, 100 or 1000 units'),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Effective date must be a date').refine((d) => {
    const t = new Date(`${d}T00:00:00Z`)
    return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d
  }, 'Effective date is not a real date'),
  reason: z.string().trim().min(10, 'Please give the reason for the change (at least 10 characters)').max(500, 'Reason is too long (500 characters at most)'),
  idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
})
export type SubmissionInput = z.infer<typeof submissionSchema>

export const decisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  reason: z.string().trim().max(500).optional(),
}).refine(d => d.decision === 'approve' || (d.reason && d.reason.length >= 5), { message: 'Give a reason for the rejection (at least 5 characters)', path: ['reason'] })

export class WorkflowError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

/** Items this supplier supplies according to SAP (price conditions). */
export function itemsForVendor(db: DB, vendorId: string) {
  return db.prepare(`SELECT DISTINCT c.material, m.description, m.uom FROM sap_conditions c JOIN materials m ON m.material = c.material
    WHERE c.vendor_id = ? ORDER BY c.material`).all(vendorId) as { material: string, description: string, uom: string }[]
}

/** The supplier's current price for an item (latest approved submission, else SAP / price list). */
export function currentPrice(db: DB, vendorId: string, material: string, date = today()) {
  const p = supplierPrices(db, material, date, 'approved').find(x => x.vendorId === vendorId)
  return p ? { price: p.price, currency: p.currency, per: p.per, from: p.from, effective: p.effective } : null
}

export function submit(db: DB, user: { id: number, email: string, vendor_id: string | null }, input: SubmissionInput, requestId?: string) {
  if (!user.vendor_id) throw new WorkflowError('Only supplier accounts can submit prices', 403)
  const linked = db.prepare('SELECT 1 FROM sap_conditions WHERE vendor_id = ? AND material = ? LIMIT 1').get(user.vendor_id, input.material)
  if (!linked) throw new WorkflowError('You can only submit prices for items you supply', 403)
  if (input.idempotencyKey) {
    const dup = db.prepare('SELECT id FROM submissions WHERE idempotency_key = ?').get(input.idempotencyKey) as { id: number } | undefined
    if (dup) return getSubmission(db, dup.id)!
  }
  const pending = db.prepare('SELECT id FROM submissions WHERE vendor_id = ? AND material = ? AND effective_date = ? AND status = \'pending\'')
    .get(user.vendor_id, input.material, input.effectiveDate) as { id: number } | undefined
  if (pending) throw new WorkflowError(`You already have a pending submission (#${pending.id}) for this item and date. Wait for the decision or withdraw it.`, 409)
  const prev = currentPrice(db, user.vendor_id, input.material, input.effectiveDate)
  let changePct: string | null = null
  let flagged = 0
  const flagReasons: string[] = []
  if (prev) {
    if (prev.currency !== input.currency) { flagged = 1; flagReasons.push(`currency changes from ${prev.currency} to ${input.currency}`) }
    else {
      const before = new Decimal(prev.price).div(prev.per)
      const after = new Decimal(input.price).div(input.per)
      const pct = after.div(before).minus(1).times(100)
      changePct = pct.toFixed(2)
      if (pct.abs().gt(getConfig().flagChangePct)) { flagged = 1; flagReasons.push(`change of ${pct.toFixed(1)}% is above the ${getConfig().flagChangePct}% limit`) }
    }
    if (prev.per !== input.per) flagReasons.push(`price unit changes from per ${prev.per} to per ${input.per}`)
  }
  else { flagged = 1; flagReasons.push('no current price known for this supplier and item') }
  if (input.effectiveDate < today()) { flagged = 1; flagReasons.push('effective date is in the past') }
  const r = db.prepare(`INSERT INTO submissions (vendor_id, material, price, currency, per, effective_date, reason, status, previous_price, previous_currency, previous_per,
      change_pct, flagged, flag_reason, submitted_by, submitted_at, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(user.vendor_id, input.material, new Decimal(input.price).toString(), input.currency, input.per, input.effectiveDate, input.reason,
      prev?.price ?? null, prev?.currency ?? null, prev?.per ?? null, changePct, flagged, flagReasons.join('; ') || null, user.id, nowIso(), input.idempotencyKey ?? null)
  const id = Number(r.lastInsertRowid)
  audit(db, user, 'submission.create', { entity: 'submission', entityId: id, oldValue: prev, newValue: { price: input.price, currency: input.currency, per: input.per, effective: input.effectiveDate }, reason: input.reason, requestId })
  notify(db, null, 'item_manager', `New price submission #${id} for item ${input.material}${flagged ? ' (flagged)' : ''}`)
  return getSubmission(db, id)!
}

export function getSubmission(db: DB, id: number) {
  return db.prepare(`SELECT s.*, v.name AS vendor_name, m.description AS item_description, u.email AS submitted_by_email, d.email AS decided_by_email
    FROM submissions s LEFT JOIN vendors v ON v.vendor_id = s.vendor_id LEFT JOIN materials m ON m.material = s.material
    LEFT JOIN users u ON u.id = s.submitted_by LEFT JOIN users d ON d.id = s.decided_by WHERE s.id = ?`).get(id) as Record<string, unknown> | undefined
}

export function listSubmissions(db: DB, filter: { vendorId?: string, status?: string, limit?: number }) {
  const where: string[] = []
  const args: unknown[] = []
  if (filter.vendorId) { where.push('s.vendor_id = ?'); args.push(filter.vendorId) }
  if (filter.status) { where.push('s.status = ?'); args.push(filter.status) }
  return db.prepare(`SELECT s.id, s.vendor_id, v.name AS vendor_name, s.material, m.description AS item_description, s.price, s.currency, s.per, s.effective_date,
      s.reason, s.status, s.previous_price, s.previous_currency, s.previous_per, s.change_pct, s.flagged, s.flag_reason, s.submitted_at, s.decided_at,
      s.decision_reason, s.exported_at FROM submissions s LEFT JOIN vendors v ON v.vendor_id = s.vendor_id LEFT JOIN materials m ON m.material = s.material
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY s.submitted_at DESC, s.id DESC LIMIT ?`).all(...args, filter.limit ?? 500)
}

export function decide(db: DB, actor: { id: number, email: string }, id: number, decision: 'approve' | 'reject', reason: string | undefined, requestId?: string) {
  return db.transaction(() => {
    const s = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id) as { status: string, vendor_id: string, material: string, price: string, currency: string, per: number, effective_date: string, submitted_by: number } | undefined
    if (!s) throw new WorkflowError('No such submission', 404)
    if (s.status !== 'pending') throw new WorkflowError(`This submission is already ${s.status}`, 409)
    const status = decision === 'approve' ? 'approved' : 'rejected'
    const oldPrice = currentPrice(db, s.vendor_id, s.material, s.effective_date)
    db.prepare('UPDATE submissions SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ? WHERE id = ? AND status = \'pending\'')
      .run(status, actor.id, nowIso(), reason || null, id)
    audit(db, actor, `submission.${status}`, { entity: 'submission', entityId: id, oldValue: { status: 'pending' }, newValue: { status }, reason: reason || null, requestId })
    if (status === 'approved') {
      audit(db, actor, 'price.change', { entity: 'price', entityId: `${s.vendor_id}/${s.material}`,
        oldValue: oldPrice, newValue: { price: s.price, currency: s.currency, per: s.per, effective: s.effective_date, submission: id }, requestId })
    }
    notify(db, s.submitted_by, null, `Your submission #${id} for item ${s.material} was ${status}${reason ? `: ${reason}` : ''}`)
    return getSubmission(db, id)!
  })()
}

export function withdraw(db: DB, user: { id: number, email: string, vendor_id: string | null }, id: number, requestId?: string) {
  const s = db.prepare('SELECT status, vendor_id FROM submissions WHERE id = ?').get(id) as { status: string, vendor_id: string } | undefined
  if (!s || s.vendor_id !== user.vendor_id) throw new WorkflowError('No such submission', 404)
  if (s.status !== 'pending') throw new WorkflowError('Only a pending submission can be withdrawn', 409)
  db.prepare('UPDATE submissions SET status = \'withdrawn\', decided_at = ? WHERE id = ?').run(nowIso(), id)
  audit(db, user, 'submission.withdrawn', { entity: 'submission', entityId: id, oldValue: { status: 'pending' }, newValue: { status: 'withdrawn' }, requestId })
}

export function notify(db: DB, userId: number | null, role: string | null, message: string) {
  // Email is simulated: notifications are shown on the page (and logged), not emailed.
  db.prepare('INSERT INTO notifications (at, user_id, role, message) VALUES (?, ?, ?, ?)').run(nowIso(), userId, role, message)
}

/** Approved prices as a file the item manager types into SAP (ME12/MEK1), since we cannot write to SAP. */
export function exportForSap(db: DB, actor: { id: number, email: string }, onlyNew: boolean, requestId?: string) {
  const rows = db.prepare(`SELECT s.id, s.vendor_id, v.name AS vendor_name, s.material, m.description, s.price, s.currency, s.per, m.uom, s.effective_date,
      s.reason, s.decided_at, s.exported_at FROM submissions s JOIN vendors v ON v.vendor_id = s.vendor_id JOIN materials m ON m.material = s.material
      WHERE s.status = 'approved' ${onlyNew ? 'AND s.exported_at IS NULL' : ''} ORDER BY s.effective_date, s.vendor_id, s.material`).all() as Record<string, string | number | null>[]
  const esc = (v: unknown) => {
    let t = v === null || v === undefined ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}` // spreadsheet formula injection
    return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  const sapDate = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
  const header = ['Vendor', 'Vendor name', 'Material', 'Material description', 'Net price', 'Crcy', 'Per', 'UoM', 'Valid from', 'Valid to', 'Reason', 'Submission', 'Approved at']
  const lines = [header.join(';')]
  for (const r of rows) {
    lines.push([String(r.vendor_id).padStart(10, '0'), r.vendor_name, String(r.material).padStart(18, '0'), r.description,
      String(r.price).replace('.', ','), r.currency, r.per, r.uom, sapDate(String(r.effective_date)), '31.12.9999', r.reason, r.id, r.decided_at].map(esc).join(';'))
  }
  const now = nowIso()
  const mark = db.prepare('UPDATE submissions SET exported_at = ? WHERE id = ? AND exported_at IS NULL')
  db.transaction(() => { for (const r of rows) mark.run(now, r.id) })()
  audit(db, actor, 'export.sap', { newValue: { rows: rows.length, onlyNew }, requestId })
  return { csv: `${lines.join('\r\n')}\r\n`, rows: rows.length }
}
