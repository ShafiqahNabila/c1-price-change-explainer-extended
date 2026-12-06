import { describe, expect, it } from 'vitest'
import { passwordSchema, userCreateSchema } from '../../server/lib/auth'
import { parseDate, parseNumber, sapInvertedDate, SupplierMatcher } from '../../server/lib/clean'
import { decisionSchema, submissionSchema } from '../../server/lib/workflow'

const ok = { material: '100018', price: '12.50', currency: 'MYR', per: 1, effectiveDate: '2027-01-01', reason: 'Copper price up 9% since June (LME)' }

describe('price submission validation', () => {
  it('accepts a correct submission', () => expect(submissionSchema.safeParse(ok).success).toBe(true))
  it.each([
    ['price zero', { price: '0' }], ['price negative', { price: '-1' }], ['price with letters', { price: '12a' }],
    ['too many decimals', { price: '1.1234567' }], ['float exponent', { price: '1e5' }], ['currency not allowed', { currency: 'GBP' }],
    ['per not allowed', { per: 10 }], ['not a date', { effectiveDate: '2027-02-30' }], ['date format', { effectiveDate: '01/01/2027' }],
    ['reason missing', { reason: '' }], ['reason too short', { reason: 'up' }], ['reason too long', { reason: 'x'.repeat(501) }],
    ['material not numeric', { material: '1;DROP TABLE' }],
  ])('rejects %s', (_, change) => {
    expect(submissionSchema.safeParse({ ...ok, ...change }).success).toBe(false)
  })
  it('rejection needs a reason, approval does not', () => {
    expect(decisionSchema.safeParse({ decision: 'reject' }).success).toBe(false)
    expect(decisionSchema.safeParse({ decision: 'reject', reason: 'Reason does not explain 40%' }).success).toBe(true)
    expect(decisionSchema.safeParse({ decision: 'approve' }).success).toBe(true)
  })
})

describe('accounts', () => {
  it('requires strong passwords', () => {
    expect(passwordSchema.safeParse('short').success).toBe(false)
    expect(passwordSchema.safeParse('alllowercase1234').success).toBe(false)
    expect(passwordSchema.safeParse('Good-Password-2026').success).toBe(true)
  })
  it('supplier accounts must be linked to a supplier', () => {
    expect(userCreateSchema.safeParse({ email: 'a@b.my', name: 'AB', role: 'supplier', password: 'Good-Password-2026' }).success).toBe(false)
  })
})

describe('legacy cleaning', () => {
  it('parses SAP and Excel formats', () => {
    expect(parseNumber('3,45-', true)).toBe('-3.45')
    expect(parseNumber('1.000', true)).toBe('1000')
    expect(parseNumber('CNY 3.74')).toBe('3.74')
    expect(parseDate('01/10/2025')).toBe('2025-10-01')
    expect(parseDate('01-Jan-27')).toBe('2027-01-01')
    expect(sapInvertedDate('79738998')).toBe('2026-10-01')
  })
  it('matches supplier names written differently', () => {
    const m = new SupplierMatcher(new Map([['18', 'HO CHI MINH HARDWARE JSC'], ['3', 'BINTANG SUPPLIES SDN BHD']]))
    expect(m.match('Ho Chi').vendorId).toBe('18')
    expect(m.match('Bintang Supplies').vendorId).toBe('3')
    expect(m.match('Munich Sensortechnik').vendorId).toBe(null)
  })
})
