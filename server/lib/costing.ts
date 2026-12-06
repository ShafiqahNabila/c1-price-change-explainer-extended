// Re-costing (found from CS03 and the exports, same rule as SAP):
//   item unit cost = simple average, over every supplier with a price valid on the costing
//   date, of  price / per x MYR rate (latest TCURR rate valid on that date).
//   product material cost = sum(qty x unit cost).
// Before any submission is applied, re-costing on SAP's costing date must reproduce the
// SAP costed BOM (checked by verifyAgainstSap and by the tests). All money is Decimal.
import Decimal from 'decimal.js'
import type { DB } from './db'

export const TOL_COST = new Decimal('0.00006')
export const TOL_PRICE = new Decimal('0.0051')

export interface SupplierPrice {
  vendorId: string, name: string, price: string, currency: string, per: number, rate: string, myrUnit: string,
  from: 'price list' | 'SAP condition' | 'approved submission' | 'pending submission', effective: string | null,
  submissionId?: number, reason?: string, source?: string
}
export interface Flag { kind: string, detail: string, source?: string | null }

export function fxRate(db: DB, currency: string, date: string): Decimal | null {
  if (currency === 'MYR') return new Decimal(1)
  const r = db.prepare('SELECT rate FROM fx_rates WHERE currency = ? AND valid_from <= ? ORDER BY valid_from DESC LIMIT 1').get(currency, date) as { rate: string } | undefined
  return r ? new Decimal(r.rate) : null
}

interface Cond { vendor_id: string, price: string, currency: string, per: number, valid_from: string, source: string }
interface Legacy { vendor_id: string, effective: string, price: string, currency: string, per: number | null, source: string, id: number }
interface Sub { id: number, vendor_id: string, price: string, currency: string, per: number, effective_date: string, reason: string, status: string, decided_at: string | null, submitted_at: string }

/** Prices per supplier for one item on a date. `include` chooses which submissions overlay SAP/legacy prices. */
export function supplierPrices(db: DB, material: string, date: string, include: 'none' | 'approved' | 'approved+pending' = 'approved', flags: Flag[] = []): SupplierPrice[] {
  const conds = db.prepare(`SELECT vendor_id, price, currency, per, valid_from, source FROM sap_conditions
    WHERE material = ? AND valid_from <= ? AND valid_to >= ?`).all(material, date, date) as Cond[]
  // Legacy price-list rows are only used up to SAP's costing date: later quotes (for example
  // next year's) enter the system as supplier submissions, not from the Excel files.
  const cd = (db.prepare('SELECT MAX(costing_date) AS d FROM costed_bom').get() as { d: string | null }).d || date
  const cutoff = date < cd ? date : cd
  const legacy = db.prepare(`SELECT id, vendor_id, effective, price, currency, per, source FROM legacy_prices
    WHERE material = ? AND vendor_id IS NOT NULL AND pending = 0 AND price IS NOT NULL AND effective IS NOT NULL AND effective <= ?
    ORDER BY effective, id`).all(material, cutoff) as Legacy[]
  const statuses = include === 'none' ? [] : include === 'approved' ? ['approved'] : ['approved', 'pending']
  const subs = statuses.length
    ? db.prepare(`SELECT id, vendor_id, price, currency, per, effective_date, reason, status, decided_at, submitted_at FROM submissions
        WHERE material = ? AND effective_date <= ? AND status IN (${statuses.map(() => '?').join(',')})
        ORDER BY effective_date, COALESCE(decided_at, submitted_at), id`).all(material, date, ...statuses) as Sub[]
    : []
  const names = new Map((db.prepare('SELECT vendor_id, name FROM vendors').all() as { vendor_id: string, name: string }[]).map(v => [v.vendor_id, v.name]))
  const latestLegacy = new Map<string, Legacy>()
  for (const l of legacy) latestLegacy.set(l.vendor_id, l)
  const out = new Map<string, SupplierPrice>()
  for (const c of conds) {
    const l = latestLegacy.get(c.vendor_id)
    let price = c.price
    let currency = c.currency
    let per = c.per
    let from: SupplierPrice['from'] = 'SAP condition'
    let effective: string | null = c.valid_from
    let source = c.source
    if (l) {
      const lper = l.per || c.per
      const same = l.currency === c.currency && new Decimal(l.price).div(lper).minus(new Decimal(c.price).div(c.per)).abs().times(c.per).lte(TOL_PRICE)
      if (same) { price = l.price; currency = l.currency; per = lper; from = 'price list'; effective = l.effective; source = l.source }
      else flags.push({ kind: 'price_conflict', detail: `${names.get(c.vendor_id) || c.vendor_id}: price list says ${l.currency} ${l.price} per ${lper} from ${l.effective}, SAP says ${c.currency} ${c.price} per ${c.per} from ${c.valid_from}. SAP price used.`, source: l.source })
    }
    else {
      flags.push({ kind: 'missing_in_price_list', detail: `${names.get(c.vendor_id) || c.vendor_id} has a SAP price but no price list row; SAP price used`, source: c.source })
    }
    const rate = fxRate(db, currency, date)
    if (!rate) { flags.push({ kind: 'no_fx_rate', detail: `no ${currency} rate on ${date}` }); continue }
    out.set(c.vendor_id, { vendorId: c.vendor_id, name: names.get(c.vendor_id) || c.vendor_id, price, currency, per, rate: rate.toString(),
      myrUnit: new Decimal(price).div(per).times(rate).toString(), from, effective, source })
  }
  for (const s of subs) {
    const cur = out.get(s.vendor_id)
    if (cur && cur.effective && cur.effective > s.effective_date && cur.from !== 'approved submission' && cur.from !== 'pending submission') continue
    const rate = fxRate(db, s.currency, date)
    if (!rate) { flags.push({ kind: 'no_fx_rate', detail: `no ${s.currency} rate on ${date}` }); continue }
    out.set(s.vendor_id, { vendorId: s.vendor_id, name: names.get(s.vendor_id) || s.vendor_id, price: s.price, currency: s.currency, per: s.per,
      rate: rate.toString(), myrUnit: new Decimal(s.price).div(s.per).times(rate).toString(),
      from: s.status === 'approved' ? 'approved submission' : 'pending submission', effective: s.effective_date, submissionId: s.id, reason: s.reason })
  }
  return [...out.values()]
}

export function unitCost(prices: SupplierPrice[]): Decimal | null {
  if (!prices.length) return null
  return prices.reduce((a, p) => a.plus(p.myrUnit), new Decimal(0)).div(prices.length)
}

export interface BomLine { product: string, product_description: string, material: string, description: string, qty: string, uom: string, unit_cost: string, value: string, costing_date: string, source: string }

export function bomLines(db: DB, product: string): BomLine[] {
  return db.prepare('SELECT * FROM costed_bom WHERE product = ? ORDER BY item_no, material').all(product) as BomLine[]
}

/** Re-cost a product on SAP's costing date without any submission and compare with SAP. */
export function verifyAgainstSap(db: DB, product: string) {
  const lines = bomLines(db, product)
  let total = new Decimal(0)
  let sapTotal = new Decimal(0)
  const mismatches: { material: string, sap: string, recost: string | null }[] = []
  for (const l of lines) {
    const u = unitCost(supplierPrices(db, l.material, l.costing_date, 'none'))
    sapTotal = sapTotal.plus(l.value)
    if (!u || u.minus(l.unit_cost).abs().gt(TOL_COST)) mismatches.push({ material: l.material, sap: l.unit_cost, recost: u ? u.toFixed(5) : null })
    total = total.plus(new Decimal(l.qty).times(u || 0))
  }
  return { product, items: lines.length, ok: mismatches.length === 0 && lines.length > 0, recostTotal: total.toFixed(4), sapTotal: sapTotal.toFixed(4), mismatches }
}

export interface ItemComparison {
  material: string, description: string, qty: string, uom: string,
  oldUnit: string | null, sapUnit: string, newUnit: string | null,
  vsSap: string, vsOld: string | null, shareVsSapPct: string | null, shareVsOldPct: string | null,
  direction: 'up' | 'down' | 'unchanged', suppliers: SupplierPrice[], flags: Flag[],
  evidence: { id: string, submissionId: number, supplier: string, vendorId: string, effective: string, submittedAt: string, status: string, price: string, currency: string, per: number, previous: string | null, changePct: string | null, reason: string, applied: boolean, flagged: boolean, flagReason: string | null }[]
}

/** Procurement view: SAP costed BOM now vs re-costed on `date` with submissions vs last year's BOM. */
export function compareProduct(db: DB, product: string, date: string, include: 'approved' | 'approved+pending' = 'approved') {
  const lines = bomLines(db, product)
  if (!lines.length) throw new Error('product not found in the SAP costed BOM')
  const old = new Map((db.prepare('SELECT material, unit_cost, ext_cost, qty FROM old_bom WHERE product = ?').all(product) as { material: string, unit_cost: string, ext_cost: string, qty: string }[]).map(o => [o.material, o]))
  const oldTotals = db.prepare('SELECT material, labour_pct, overhead_pct, product_cost FROM old_bom_totals WHERE product = ?').get(product) as { material: string, labour_pct: string | null, overhead_pct: string | null, product_cost: string | null } | undefined
  const verify = verifyAgainstSap(db, product)
  const items: ItemComparison[] = []
  let newTotal = new Decimal(0)
  let sapTotal = new Decimal(0)
  for (const l of lines) {
    const flags: Flag[] = []
    const prices = supplierPrices(db, l.material, date, include, flags)
    const u = unitCost(prices)
    const newExt = new Decimal(l.qty).times(u || l.unit_cost)
    newTotal = newTotal.plus(newExt)
    sapTotal = sapTotal.plus(l.value)
    const o = old.get(l.material)
    const subs = db.prepare(`SELECT s.*, v.name AS vendor_name FROM submissions s LEFT JOIN vendors v ON v.vendor_id = s.vendor_id
      WHERE s.material = ? AND s.status IN ('approved','pending') ORDER BY s.effective_date, s.id`).all(l.material) as (Sub & { vendor_name: string, previous_price: string | null, change_pct: string | null, flagged: number, flag_reason: string | null })[]
    const appliedIds = new Set(prices.map(p => p.submissionId).filter(Boolean))
    const vsSap = newExt.minus(l.value)
    items.push({
      material: l.material, description: l.description, qty: l.qty, uom: l.uom,
      oldUnit: o ? o.unit_cost : null, sapUnit: l.unit_cost, newUnit: u ? u.toFixed(5) : null,
      vsSap: vsSap.toFixed(4), vsOld: o ? newExt.minus(o.ext_cost).toFixed(4) : null, shareVsSapPct: null, shareVsOldPct: null,
      direction: vsSap.abs().lt('0.00005') ? 'unchanged' : vsSap.gt(0) ? 'up' : 'down',
      suppliers: prices, flags,
      evidence: subs.map(s => ({ id: `S${s.id}`, submissionId: s.id, supplier: s.vendor_name || s.vendor_id, vendorId: s.vendor_id, effective: s.effective_date, submittedAt: s.submitted_at, status: s.status,
        price: s.price, currency: s.currency, per: s.per, previous: s.previous_price, changePct: s.change_pct, reason: s.reason, applied: appliedIds.has(s.id), flagged: !!s.flagged, flagReason: s.flag_reason })),
    })
  }
  const oldTotal = oldTotals ? new Decimal(oldTotals.material) : null
  const dSap = newTotal.minus(sapTotal)
  const dOld = oldTotal ? newTotal.minus(oldTotal) : null
  for (const it of items) {
    it.shareVsSapPct = dSap.abs().gt('0.00005') ? new Decimal(it.vsSap).div(dSap).times(100).toFixed(1) : null
    it.shareVsOldPct = dOld && dOld.abs().gt('0.00005') && it.vsOld ? new Decimal(it.vsOld).div(dOld).times(100).toFixed(1) : null
  }
  items.sort((a, b) => new Decimal(b.vsSap).abs().cmp(new Decimal(a.vsSap).abs()) || (b.vsOld && a.vsOld ? new Decimal(b.vsOld).abs().cmp(new Decimal(a.vsOld).abs()) : 0))
  const lab = new Decimal(oldTotals?.labour_pct || '0.08')
  const ovh = new Decimal(oldTotals?.overhead_pct || '0.12')
  return {
    product, description: lines[0]!.product_description, date, include, sapCostingDate: lines[0]!.costing_date,
    verify,
    totals: {
      old: oldTotal ? oldTotal.toFixed(4) : null, sap: sapTotal.toFixed(4), recost: newTotal.toFixed(4),
      vsSap: dSap.toFixed(4), vsSapPct: sapTotal.gt(0) ? dSap.div(sapTotal).times(100).toFixed(2) : null,
      vsOld: dOld ? dOld.toFixed(4) : null, vsOldPct: oldTotal && oldTotal.gt(0) && dOld ? dOld.div(oldTotal).times(100).toFixed(2) : null,
      productCostRecost: newTotal.times(lab.plus(ovh).plus(1)).toFixed(4), labourPct: lab.toString(), overheadPct: ovh.toString(),
    },
    items,
  }
}
