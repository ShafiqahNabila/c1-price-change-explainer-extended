// Legacy import: read only, repeatable, flags what SAP does not know, survives bad files.
import { cpSync, mkdtempSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDb } from '../../server/lib/db'
import { runImport } from '../../server/lib/importer'
import { submit } from '../../server/lib/workflow'
import { freshDb, future, makeUsers, SAMPLE } from './helpers'

describe('legacy import', () => {
  it('imports the sample and can be run again without losing the system data', () => {
    const db = freshDb()
    const u = makeUsers(db)
    submit(db, u.bintang, { material: '100018', price: '12.40', currency: 'MYR', per: 1, effectiveDate: future(), reason: 'Stainless steel coil up 8% at the mill' })
    const first = (db.prepare('SELECT COUNT(*) AS n FROM legacy_prices').get() as { n: number }).n
    const again = runImport(db, join(SAMPLE, 'exports'), join(SAMPLE, 'company_files'))
    expect(again.status).toBe('ok')
    expect((db.prepare('SELECT COUNT(*) AS n FROM legacy_prices').get() as { n: number }).n).toBe(first)
    expect((db.prepare('SELECT COUNT(*) AS n FROM submissions').get() as { n: number }).n).toBe(1)
    expect(again.summary).toMatchObject({ bomLines: 49, oldBoms: 3 })
  })

  it('never writes to the legacy folders', () => {
    const before = readdirSync(join(SAMPLE, 'company_files', 'price_lists')).map(f => statSync(join(SAMPLE, 'company_files', 'price_lists', f)).mtimeMs)
    freshDb()
    const after = readdirSync(join(SAMPLE, 'company_files', 'price_lists')).map(f => statSync(join(SAMPLE, 'company_files', 'price_lists', f)).mtimeMs)
    expect(after).toEqual(before)
  })

  it('flags a broken file and an unknown supplier instead of dropping them silently', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pce-'))
    cpSync(SAMPLE, dir, { recursive: true })
    writeFileSync(join(dir, 'company_files', 'price_lists', 'PriceList_100099_BROKEN.xlsx'), 'not an excel file')
    const db = openDb(':memory:')
    const r = runImport(db, join(dir, 'exports'), join(dir, 'company_files'))
    expect(r.status).toBe('ok')
    const kinds = (db.prepare('SELECT kind, detail FROM import_issues').all() as { kind: string, detail: string }[])
    expect(kinds.some(k => k.kind === 'file_error' && k.detail.includes('PriceList_100099_BROKEN.xlsx'))).toBe(true)
    expect(kinds.some(k => k.kind === 'supplier_not_in_sap')).toBe(true)
  })

  it('reports a failed import (missing SAP files) without crashing', () => {
    const db = openDb(':memory:')
    const r = runImport(db, '/nonexistent', '/nonexistent')
    expect(r.status).toBe('failed')
  })
})
