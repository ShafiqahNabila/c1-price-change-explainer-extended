// Accounts and sessions (PR-6). Passwords hashed with bcrypt (cost 12). Sessions are random
// tokens; only their SHA-256 hash is stored. Failed logins lock the account for a while.
import bcrypt from 'bcryptjs'
import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import { audit } from './audit'
import { getConfig } from './config'
import { type DB, nowIso } from './db'

export type Role = 'supplier' | 'item_manager' | 'procurement' | 'admin'
export const ROLES: Role[] = ['supplier', 'item_manager', 'procurement', 'admin']

export interface User { id: number, email: string, name: string, role: Role, vendor_id: string | null, disabled: number, failed_logins: number, locked_until: string | null, password_hash: string }
export type PublicUser = Pick<User, 'id' | 'email' | 'name' | 'role' | 'vendor_id'> & { vendor_name?: string | null }

export const passwordSchema = z.string().min(12, 'Password must have at least 12 characters').max(200)
  .refine(p => /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p), 'Password needs upper case, lower case and a number')

export const userCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  name: z.string().trim().min(2).max(120),
  role: z.enum(['supplier', 'item_manager', 'procurement', 'admin']),
  vendorId: z.string().trim().regex(/^\d{1,10}$/).optional().nullable(),
  password: passwordSchema,
}).refine(u => u.role !== 'supplier' || !!u.vendorId, { message: 'A supplier account must be linked to a supplier', path: ['vendorId'] })

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export function hashPassword(p: string) {
  return bcrypt.hashSync(p, 12)
}

export function publicUser(db: DB, u: User): PublicUser {
  const v = u.vendor_id ? db.prepare('SELECT name FROM vendors WHERE vendor_id = ?').get(u.vendor_id) as { name: string } | undefined : undefined
  return { id: u.id, email: u.email, name: u.name, role: u.role, vendor_id: u.vendor_id, vendor_name: v?.name ?? null }
}

export function createUser(db: DB, input: z.infer<typeof userCreateSchema>, actor: { id: number | null, email: string | null }, requestId?: string): PublicUser {
  if (input.role === 'supplier' && !db.prepare('SELECT 1 FROM vendors WHERE vendor_id = ?').get(input.vendorId)) {
    throw new Error('That supplier is not in the SAP vendor list')
  }
  const r = db.prepare('INSERT INTO users (email, name, role, vendor_id, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(input.email, input.name, input.role, input.role === 'supplier' ? input.vendorId : null, hashPassword(input.password), nowIso())
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid) as User
  audit(db, actor, 'user.create', { entity: 'user', entityId: user.id, newValue: { email: user.email, role: user.role, vendor_id: user.vendor_id }, requestId })
  return publicUser(db, user)
}

export function userCount(db: DB) {
  return (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n
}

export type LoginResult = { ok: true, token: string, csrf: string, user: PublicUser } | { ok: false, message: string, locked?: boolean }

const GENERIC = 'Wrong email or password.'
let dummy: string | null = null
const dummyHash = () => (dummy ??= hashPassword(randomBytes(16).toString('hex')))

export function login(db: DB, email: string, password: string, requestId?: string): LoginResult {
  const cfg = getConfig()
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as User | undefined
  const now = new Date()
  if (!u) {
    bcrypt.compareSync(password, dummyHash()) // same time as a real check, so emails cannot be guessed
    audit(db, { id: null, email }, 'login.failed', { reason: 'unknown email', requestId })
    return { ok: false, message: GENERIC }
  }
  if (u.disabled) {
    audit(db, { id: u.id, email: u.email }, 'login.failed', { reason: 'account disabled', requestId })
    return { ok: false, message: 'This account is disabled. Ask the administrator.' }
  }
  if (u.locked_until && new Date(u.locked_until) > now) {
    audit(db, { id: u.id, email: u.email }, 'login.failed', { reason: 'account locked', requestId })
    return { ok: false, message: 'Too many failed attempts. The account is locked for a few minutes.', locked: true }
  }
  if (!bcrypt.compareSync(password, u.password_hash)) {
    const fails = u.failed_logins + 1
    const lock = fails >= cfg.loginMaxFailures ? new Date(now.getTime() + cfg.lockMinutes * 60000).toISOString() : null
    db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(lock ? 0 : fails, lock, u.id)
    audit(db, { id: u.id, email: u.email }, lock ? 'account.locked' : 'login.failed', { reason: lock ? `${fails} failed attempts` : 'wrong password', requestId })
    return lock ? { ok: false, message: 'Too many failed attempts. The account is locked for a few minutes.', locked: true } : { ok: false, message: GENERIC }
  }
  db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?').run(u.id)
  const token = randomBytes(32).toString('base64url')
  const csrf = randomBytes(24).toString('base64url')
  const expires = new Date(now.getTime() + cfg.sessionHours * 3600000).toISOString()
  db.prepare('INSERT INTO sessions (token_hash, user_id, csrf, created_at, expires_at) VALUES (?, ?, ?, ?, ?)').run(sha(token), u.id, csrf, nowIso(), expires)
  audit(db, { id: u.id, email: u.email }, 'login.ok', { requestId })
  return { ok: true, token, csrf, user: publicUser(db, u) }
}

export function sessionUser(db: DB, token: string | undefined): { user: User, csrf: string } | null {
  if (!token) return null
  const s = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(sha(token)) as { user_id: number, csrf: string, expires_at: string } | undefined
  if (!s) return null
  if (new Date(s.expires_at) < new Date()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token))
    return null
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(s.user_id) as User | undefined
  if (!user || user.disabled) return null
  return { user, csrf: s.csrf }
}

export function logout(db: DB, token: string | undefined) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token))
}

export function setDisabled(db: DB, id: number, disabled: boolean, actor: { id: number, email: string }, requestId?: string) {
  if (id === actor.id && disabled) throw new Error('You cannot disable your own account')
  const before = db.prepare('SELECT disabled, role FROM users WHERE id = ?').get(id) as { disabled: number, role: Role } | undefined
  if (!before) throw new Error('No such user')
  if (disabled && before.role === 'admin') {
    const admins = (db.prepare('SELECT COUNT(*) AS n FROM users WHERE role = \'admin\' AND disabled = 0').get() as { n: number }).n
    if (admins <= 1) throw new Error('The last active administrator cannot be disabled')
  }
  db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(disabled ? 1 : 0, id)
  if (disabled) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
  audit(db, actor, disabled ? 'user.disable' : 'user.enable', { entity: 'user', entityId: id, oldValue: { disabled: before.disabled }, newValue: { disabled: disabled ? 1 : 0 }, requestId })
}

export function resetPassword(db: DB, id: number, password: string, actor: { id: number, email: string }, requestId?: string) {
  passwordSchema.parse(password)
  const r = db.prepare('UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?').run(hashPassword(password), id)
  if (!r.changes) throw new Error('No such user')
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id)
  audit(db, actor, 'user.password_reset', { entity: 'user', entityId: id, requestId })
}
