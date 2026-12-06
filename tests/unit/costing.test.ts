// Re-costing: reproduces today's SAP cost before any submission, then applies approved prices.
import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { compareProduct, supplierPrices, unitCost, verifyAgainstSap } from '../../server/lib/costing'
import { decide, submit } from '../../server/lib/workflow'
import { freshDb, future, makeUsers } from './helpers'

describe('re-costing', () => {
  const db = freshDb()
  it.each(['200001', '200004', '200006'])('reproduces SAP costed BOM for %s', (p) => {
    const v = verifyAgainstSap(db, p)
    expect(v.ok).toBe(true)
    expect(v.mismatches).toEqual([])
    expect(Math.abs(Number(v.recostTotal) - Number(v.sapTotal))).toBeLessThan(0.001)
  })

  it('known item: 100018 Air Fryer Basket = average of 4 suppliers in MYR', () => {
    const prices = supplierPrices(db, '100018', '2026-12-01', 'none')
    expect(prices).toHaveLength(4)
    expect(unitCost(prices)!.toFixed(5)).toBe('10.91120')
  })

  it('flags the Excel/SAP price conflict and uses the SAP price', () => {
    const flags: { kind: string, detail: string }[] = []
    const p = supplierPrices(db, '100018', '2026-12-01', 'none', flags)
    expect(flags.some(f => f.kind === 'price_conflict' && f.detail.includes('2.64') && f.detail.includes('2.46'))).toBe(true)
    expect(p.find(x => x.vendorId === '100011')!.price).toBe('2.46')
  })

  it('applies an approved price only from its effective date, with exact decimals', () => {
    const db2 = freshDb()
    const u = makeUsers(db2)
    const eff = future(40)
    const s = submit(db2, u.bintang, { material: '100018', price: '12.40', currency: 'MYR', per: 1, effectiveDate: eff, reason: 'Stainless steel coil up 8% at the mill' })
    const beforeApproval = compareProduct(db2, '200001', eff)
    expect(beforeApproval.totals.vsSap).toBe('0.0000')
    decide(db2, u.manager, Number(s.id), 'approve', undefined)
    const dayBefore = new Date(new Date(eff).getTime() - 86400000).toISOString().slice(0, 10)
    expect(compareProduct(db2, '200001', dayBefore).totals.vsSap).toBe('0.0000')
    const after = compareProduct(db2, '200001', eff)
    // Bintang 11.52 -> 12.40 among 4 suppliers: +0.88 / 4 = +0.22 per unit, qty 1
    expect(after.totals.vsSap).toBe('0.2200')
    const item = after.items.find(i => i.material === '100018')!
    expect(item.evidence[0]!.applied).toBe(true)
    expect(new Decimal(item.newUnit!).minus(item.sapUnit).toFixed(4)).toBe('0.2200')
  })

  it('pending prices only count in the what-if view', () => {
    const db2 = freshDb()
    const u = makeUsers(db2)
    const eff = future(10)
    submit(db2, u.bintang, { material: '100018', price: '12.40', currency: 'MYR', per: 1, effectiveDate: eff, reason: 'Stainless steel coil up 8% at the mill' })
    expect(compareProduct(db2, '200001', eff, 'approved').totals.vsSap).toBe('0.0000')
    expect(compareProduct(db2, '200001', eff, 'approved+pending').totals.vsSap).toBe('0.2200')
  })
})
