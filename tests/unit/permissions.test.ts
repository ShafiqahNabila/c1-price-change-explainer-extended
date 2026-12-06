// Role permissions at the service layer. Route-level checks (401/403 on every route) are
// covered by tests/e2e/journey.spec.ts against the production build.
import { describe, expect, it } from 'vitest'
import { itemsForVendor, listSubmissions, submit, withdraw } from '../../server/lib/workflow'
import { freshDb, future, makeUsers } from './helpers'

describe('a supplier only sees and changes its own items and prices', () => {
  const db = freshDb()
  const u = makeUsers(db)
  it('item list is limited to items SAP links to the supplier', () => {
    const mine = itemsForVendor(db, '100003').map(i => i.material)
    expect(mine).toContain('100018')
    expect(mine).not.toContain('100013') // only Ho Chi Minh Hardware supplies 100013
  })
  it('cannot submit for an item it does not supply', () => {
    expect(() => submit(db, u.bintang, { material: '100013', price: '1.00', currency: 'MYR', per: 1, effectiveDate: future(), reason: 'Trying to change a price that is not mine' }))
      .toThrow(/only submit prices for items you supply/)
  })
  it('non-supplier accounts cannot submit', () => {
    expect(() => submit(db, u.manager, { material: '100018', price: '1.00', currency: 'MYR', per: 1, effectiveDate: future(), reason: 'Managers do not submit prices' }))
      .toThrow(/Only supplier accounts/)
  })
  it('listing and withdrawing are scoped to the supplier', () => {
    const s = submit(db, u.dongguan, { material: '100018', price: '2.60', currency: 'USD', per: 1, effectiveDate: future(), reason: 'Stainless steel nickel surcharge raised' })
    expect(listSubmissions(db, { vendorId: '100003' }).some(r => (r as { id: number }).id === s.id)).toBe(false)
    expect(() => withdraw(db, u.bintang, Number(s.id))).toThrow(/No such submission/)
  })
})
