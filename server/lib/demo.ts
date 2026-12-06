// Demonstration accounts: ONLY when NUXT_DEMO_ACCOUNTS=true (sample-data mode, tests and the
// demo video). A normal installation never has default accounts (PR-6).
import { createUser } from './auth'
import type { DB } from './db'

export const DEMO_PASSWORD = 'Demo-Password-2026'
export const DEMO_ACCOUNTS = [
  { email: 'admin@demo.test', name: 'Demo Administrator', role: 'admin' as const },
  { email: 'manager@demo.test', name: 'Demo Item Manager', role: 'item_manager' as const },
  { email: 'procurement@demo.test', name: 'Demo Procurement', role: 'procurement' as const },
  { email: 'bintang@demo.test', name: 'Bintang Supplies (demo)', role: 'supplier' as const, vendorId: '100003' },
  { email: 'dongguan@demo.test', name: 'Dongguan Hengtai (demo)', role: 'supplier' as const, vendorId: '100011' },
  { email: 'harmoni@demo.test', name: 'Harmoni Industrial (demo)', role: 'supplier' as const, vendorId: '100006' },
]

export function seedDemoAccounts(db: DB) {
  for (const a of DEMO_ACCOUNTS) {
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(a.email)) continue
    if ('vendorId' in a && !db.prepare('SELECT 1 FROM vendors WHERE vendor_id = ?').get(a.vendorId)) continue
    createUser(db, { ...a, vendorId: 'vendorId' in a ? a.vendorId : null, password: DEMO_PASSWORD }, { id: null, email: 'demo-seed' })
  }
}
