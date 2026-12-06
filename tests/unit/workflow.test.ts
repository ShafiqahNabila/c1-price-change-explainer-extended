// Approval flow, double submissions, flags, audit trail, export, login lockout.
import { describe, expect, it } from 'vitest'
import { login, sessionUser, setDisabled } from '../../server/lib/auth'
import { decide, exportForSap, listSubmissions, submit, withdraw, WorkflowError } from '../../server/lib/workflow'
import { freshDb, future, makeUsers } from './helpers'

const base = { material: '100018', price: '12.40', currency: 'MYR' as const, per: 1, reason: 'Stainless steel coil up 8% at the mill' }

describe('approval flow', () => {
  it('pending -> approved, with history kept and audited', () => {
    const db = freshDb()
    const u = makeUsers(db)
    const s = submit(db, u.bintang, { ...base, effectiveDate: future() })
    expect(s.status).toBe('pending')
    expect(s.change_pct).toBe('7.64')
    const d = decide(db, u.manager, Number(s.id), 'approve', 'Matches LME trend')
    expect(d!.status).toBe('approved')
    expect(() => decide(db, u.manager, Number(s.id), 'reject', 'too late')).toThrow(WorkflowError)
    const actions = (db.prepare('SELECT action FROM audit_log ORDER BY id').all() as { action: string }[]).map(a => a.action)
    expect(actions).toEqual(expect.arrayContaining(['submission.create', 'submission.approved', 'price.change']))
    const change = db.prepare('SELECT old_value, new_value, actor_email FROM audit_log WHERE action = \'price.change\'').get() as { old_value: string, new_value: string, actor_email: string }
    expect(JSON.parse(change.old_value).price).toBe('11.52')
    expect(JSON.parse(change.new_value).price).toBe('12.4')
    expect(change.actor_email).toBe('m@test.my')
  })

  it('rejection keeps the record and notifies the supplier', () => {
    const db = freshDb()
    const u = makeUsers(db)
    const s = submit(db, u.bintang, { ...base, effectiveDate: future() })
    decide(db, u.manager, Number(s.id), 'reject', 'Reason does not explain the size of the increase')
    expect(listSubmissions(db, { vendorId: '100003' })[0]).toMatchObject({ status: 'rejected', decision_reason: 'Reason does not explain the size of the increase' })
    expect(db.prepare('SELECT message FROM notifications WHERE user_id = ?').get(u.bintang.id)).toBeTruthy()
  })

  it('prevents double submissions (same item and date, or same idempotency key)', () => {
    const db = freshDb()
    const u = makeUsers(db)
    const eff = future()
    const a = submit(db, u.bintang, { ...base, effectiveDate: eff, idempotencyKey: 'abcdef123456' })
    expect(submit(db, u.bintang, { ...base, effectiveDate: eff, idempotencyKey: 'abcdef123456' })!.id).toBe(a.id)
    expect(() => submit(db, u.bintang, { ...base, effectiveDate: eff })).toThrow(/already have a pending/)
    withdraw(db, u.bintang, Number(a.id))
    expect(submit(db, u.bintang, { ...base, effectiveDate: eff }).status).toBe('pending')
  })

  it('flags changes above the limit', () => {
    const db = freshDb()
    const u = makeUsers(db)
    const s = submit(db, u.bintang, { ...base, price: '16.00', effectiveDate: future() })
    expect(s.flagged).toBe(1)
    expect(String(s.flag_reason)).toMatch(/above the 30% limit/)
  })

  it('audit records cannot be changed or deleted', () => {
    const db = freshDb()
    const u = makeUsers(db)
    submit(db, u.bintang, { ...base, effectiveDate: future() })
    expect(() => db.prepare('UPDATE audit_log SET action = \'x\'').run()).toThrow(/append-only/)
    expect(() => db.prepare('DELETE FROM audit_log').run()).toThrow(/append-only/)
  })

  it('exports approved prices for SAP once, formula-safe', () => {
    const db = freshDb()
    const u = makeUsers(db)
    const s = submit(db, u.bintang, { ...base, reason: '=HYPERLINK("http://x") steel price up', effectiveDate: '2099-01-01' })
    decide(db, u.manager, Number(s.id), 'approve', undefined)
    const first = exportForSap(db, u.manager, true)
    expect(first.rows).toBe(1)
    expect(first.csv).toContain('0000100003;BINTANG SUPPLIES SDN BHD;000000000000100018')
    expect(first.csv).toContain('12,4;MYR;1;EA;01.01.2099;31.12.9999')
    expect(first.csv).toContain('\'=HYPERLINK')
    expect(exportForSap(db, u.manager, true).rows).toBe(0)
  })
})

describe('sign-in', () => {
  it('locks the account after repeated failures and audits it', () => {
    const db = freshDb()
    const u = makeUsers(db)
    for (let i = 0; i < 5; i++) expect(login(db, 'b@test.my', 'wrong').ok).toBe(false)
    const r = login(db, 'b@test.my', u.pw)
    expect(r.ok).toBe(false)
    expect((r as { locked?: boolean }).locked).toBe(true)
    expect(db.prepare('SELECT 1 FROM audit_log WHERE action = \'account.locked\'').get()).toBeTruthy()
  })
  it('stores only hashed passwords and session token hashes', () => {
    const db = freshDb()
    const u = makeUsers(db)
    const r = login(db, 'm@test.my', u.pw)
    expect(r.ok).toBe(true)
    const row = db.prepare('SELECT password_hash FROM users WHERE email = \'m@test.my\'').get() as { password_hash: string }
    expect(row.password_hash).toMatch(/^\$2[aby]\$12\$/)
    if (r.ok) {
      expect(db.prepare('SELECT 1 FROM sessions WHERE token_hash = ?').get(r.token)).toBeFalsy()
      expect(sessionUser(db, r.token)!.user.email).toBe('m@test.my')
    }
  })
  it('a disabled account cannot sign in and loses its sessions', () => {
    const db = freshDb()
    const u = makeUsers(db)
    const r = login(db, 'p@test.my', u.pw)
    setDisabled(db, u.proc.id, true, { id: u.admin.id, email: u.admin.email })
    if (r.ok) expect(sessionUser(db, r.token)).toBe(null)
    expect(login(db, 'p@test.my', u.pw).ok).toBe(false)
  })
})
