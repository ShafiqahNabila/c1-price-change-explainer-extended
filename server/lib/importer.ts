// Import job (PR-9): reads the legacy export files and company Excel files READ ONLY and
// replaces the legacy tables in one transaction. It can be run again at any time; the
// system's own data (users, submissions, audit) is never touched. Anything SAP does not
// know is flagged in import_issues, never silently dropped.
import { join } from 'node:path'
import { SupplierMatcher } from './clean'
import { type DB, nowIso } from './db'
import { listFiles, readOldBom, readPriceList, readSap, type PriceRow } from './legacy'

export interface ImportResult { runId: number, status: 'ok' | 'failed', summary: Record<string, number>, issues: number, error?: string }

export function runImport(db: DB, exportDir: string, companyDir: string): ImportResult {
  const started = nowIso()
  const runId = Number(db.prepare('INSERT INTO import_runs (started_at, status) VALUES (?, ?)').run(started, 'running').lastInsertRowid)
  const issues: { kind: string, detail: string, source: string | null }[] = []
  try {
    const sap = readSap(exportDir)
    const vendorNames = new Map(sap.vendors.map(v => [v.vendorId, v.name]))
    const matcher = new SupplierMatcher(vendorNames)
    const known = new Set(sap.materials.map(m => m.material))

    const prices: (PriceRow & { vendorId: string | null })[] = []
    const pl = listFiles(companyDir, ['price_lists', 'Price Lists', 'PriceLists'], /^PriceList_.*\.xlsx?$/i)
    if (!pl.dir) issues.push({ kind: 'missing_folder', detail: 'no price_lists folder in the company folder', source: null })
    for (const f of pl.files) {
      try {
        for (const r of readPriceList(join(pl.dir!, f), f)) {
          const { vendorId, method } = matcher.match(r.supplierRaw)
          if (!vendorId) issues.push({ kind: 'supplier_not_in_sap', detail: `'${r.supplierRaw}' (item ${r.material}) is not in the SAP vendor master`, source: r.source })
          else if (method === 'fuzzy') issues.push({ kind: 'supplier_fuzzy_match', detail: `'${r.supplierRaw}' matched to ${vendorNames.get(vendorId)}`, source: r.source })
          if (!known.has(r.material)) issues.push({ kind: 'material_not_in_sap', detail: `item ${r.material} is not in SAP`, source: r.source })
          prices.push({ ...r, vendorId })
        }
      }
      catch (e) {
        issues.push({ kind: 'file_error', detail: `${f}: ${(e as Error).message}`, source: f })
      }
    }

    const oldBoms: ReturnType<typeof readOldBom>[] = []
    const ob = listFiles(companyDir, ['Old Product Bom', 'old_product_bom', 'OldProductBom'], /^OldBOM_.*\.xlsx?$/i)
    if (!ob.dir) issues.push({ kind: 'missing_folder', detail: 'no Old Product Bom folder in the company folder', source: null })
    for (const f of ob.files) {
      try { oldBoms.push(readOldBom(join(ob.dir!, f), f)) }
      catch (e) { issues.push({ kind: 'file_error', detail: `${f}: ${(e as Error).message}`, source: f }) }
    }
    for (const c of sap.costed) {
      if (!known.has(c.material)) issues.push({ kind: 'material_not_in_sap', detail: `BOM item ${c.material} is not in the material master`, source: c.source })
    }

    db.transaction(() => {
      for (const t of ['vendors', 'materials', 'fx_rates', 'costed_bom', 'sap_conditions', 'legacy_prices', 'old_bom', 'old_bom_totals']) db.exec(`DELETE FROM ${t}`)
      const iv = db.prepare('INSERT INTO vendors (vendor_id, name, country, currency, source) VALUES (?, ?, ?, ?, ?)')
      for (const v of sap.vendors) iv.run(v.vendorId, v.name, v.country, v.currency, v.source)
      const im = db.prepare('INSERT INTO materials (material, type, description, uom, source) VALUES (?, ?, ?, ?, ?)')
      for (const m of sap.materials) im.run(m.material, m.type, m.description, m.uom, m.source)
      const ifx = db.prepare('INSERT OR REPLACE INTO fx_rates (currency, valid_from, rate, source) VALUES (?, ?, ?, ?)')
      for (const f of sap.fx) ifx.run(f.currency, f.validFrom, f.rate, f.source)
      const ic = db.prepare(`INSERT OR REPLACE INTO costed_bom (product, product_description, item_no, material, description, qty, uom, unit_cost, value, currency, costing_date, source)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      for (const c of sap.costed) ic.run(c.product, c.productDescription, c.itemNo, c.material, c.description, c.qty, c.uom, c.unitCost, c.value, c.currency, c.costingDate, c.source)
      const isc = db.prepare('INSERT OR REPLACE INTO sap_conditions (vendor_id, material, price, currency, per, valid_from, valid_to, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      for (const c of sap.conditions) isc.run(c.vendorId, c.material, c.price, c.currency, c.per, c.validFrom, c.validTo, c.source)
      const ip = db.prepare('INSERT INTO legacy_prices (material, vendor_id, supplier_raw, effective, price, currency, per, remark, pending, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      for (const p of prices) ip.run(p.material, p.vendorId, p.supplierRaw, p.effective, p.price, p.currency, p.per, p.remark, p.pending ? 1 : 0, p.source)
      const io = db.prepare('INSERT OR REPLACE INTO old_bom (product, material, description, qty, unit_cost, ext_cost, costing_date, fiscal_year, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      const it = db.prepare('INSERT OR REPLACE INTO old_bom_totals (product, material, labour_pct, overhead_pct, product_cost, source) VALUES (?, ?, ?, ?, ?, ?)')
      for (const b of oldBoms) {
        for (const i of b.items) io.run(b.product, i.material, i.description, i.qty, i.unitCost, i.extCost, b.costingDate, b.fiscalYear, i.source)
        it.run(b.product, b.totals.material || '0', b.totals.labourPct || null, b.totals.overheadPct || null, b.totals.product || null, b.source)
      }
      const ii = db.prepare('INSERT INTO import_issues (run_id, kind, detail, source) VALUES (?, ?, ?, ?)')
      for (const i of issues) ii.run(runId, i.kind, i.detail, i.source)
    })()
    const summary = {
      vendors: sap.vendors.length, materials: sap.materials.length, fxRates: sap.fx.length, bomLines: sap.costed.length,
      sapConditions: sap.conditions.length, priceListRows: prices.length, oldBoms: oldBoms.length,
    }
    db.prepare('UPDATE import_runs SET finished_at = ?, status = ?, summary = ? WHERE id = ?').run(nowIso(), 'ok', JSON.stringify(summary), runId)
    return { runId, status: 'ok', summary, issues: issues.length }
  }
  catch (e) {
    const error = (e as Error).message
    db.prepare('UPDATE import_runs SET finished_at = ?, status = ?, summary = ? WHERE id = ?').run(nowIso(), 'failed', JSON.stringify({ error }), runId)
    return { runId, status: 'failed', summary: {}, issues: issues.length, error }
  }
}
