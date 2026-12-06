import { join } from 'node:path'
import { createUser } from '../../server/lib/auth'
import { openDb, type DB } from '../../server/lib/db'
import { runImport } from '../../server/lib/importer'

export const SAMPLE = join(__dirname, '..', '..', 'sample_data')

export function freshDb(): DB {
  const db = openDb(':memory:')
  const r = runImport(db, join(SAMPLE, 'exports'), join(SAMPLE, 'company_files'))
  if (r.status !== 'ok') throw new Error(r.error)
  return db
}

export function makeUsers(db: DB) {
  const pw = 'Test-Password-123'
  const sys = { id: null, email: 'test' }
  const bintang = createUser(db, { email: 'b@test.my', name: 'Bintang', role: 'supplier', vendorId: '100003', password: pw }, sys)
  const dongguan = createUser(db, { email: 'd@test.my', name: 'Dongguan', role: 'supplier', vendorId: '100011', password: pw }, sys)
  const manager = createUser(db, { email: 'm@test.my', name: 'Manager', role: 'item_manager', password: pw }, sys)
  const proc = createUser(db, { email: 'p@test.my', name: 'Procurement', role: 'procurement', password: pw }, sys)
  const admin = createUser(db, { email: 'a@test.my', name: 'Admin', role: 'admin', password: pw }, sys)
  const as = (u: { id: number, email: string, vendor_id: string | null }) => ({ id: u.id, email: u.email, vendor_id: u.vendor_id })
  return { pw, bintang: as(bintang), dongguan: as(dongguan), manager: as(manager), proc: as(proc), admin: as(admin) }
}

export function future(days = 30) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
}
