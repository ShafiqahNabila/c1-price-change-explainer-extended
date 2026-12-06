// Readers for the legacy files: SAP downloads (exports folder) and the company's Excel
// files. Read only; nothing is ever written to those folders (PR-9).
import { readdirSync, readFileSync, statSync, existsSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { parseDate, parseNumber, parsePer, sapInvertedDate, stripZeros, toText } from './clean'
import { readWorkbook, rowValues, isYellow, MAX_FILE_BYTES, type Sheet, type CellValue } from './xlsx'

export const FILES = {
  bom: 'SAP_EXPORT_BOM.csv',
  costed: 'SAP_EXPORT_COSTED_BOM.csv',
  conditions: 'SAP_EXPORT_PRICE_CONDITIONS.csv',
  vendors: 'SE16_LFA1.txt',
  materials: 'SE16_MARA.txt',
  fx: 'SE16_TCURR.txt',
}

export function src(file: string, sheet: string | null, row: number) {
  return `${file}${sheet ? ` / ${sheet}` : ''} / row ${row}`
}

function readText(path: string): string {
  if (lstatSync(path).isSymbolicLink()) throw new Error('symbolic links are not read')
  if (statSync(path).size > MAX_FILE_BYTES) throw new Error('file too large')
  const buf = readFileSync(path)
  const text = buf.toString('utf8')
  return text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text
}

// ---------------------------------------------------------------- SAP list reports
export interface SapList { header: string[], rows: { line: number, cells: Record<string, string> }[], footer: Record<string, string[]>, costingDate: string | null, runDate: string | null }

export function parseSapList(text: string): SapList {
  const lines = text.split(/\r?\n/)
  let header: string[] | null = null
  const rows: SapList['rows'] = []
  const footer: Record<string, string[]> = {}
  let costingDate: string | null = null
  let runDate: string | null = null
  lines.forEach((line, i) => {
    const cells = line.split(';').map(c => c.trim())
    const low = line.toLowerCase()
    if (low.includes('costing date:')) costingDate = parseDate(low.split('costing date:')[1]!.replace(/;/g, ' ').trim().split(/\s+/)[0])
    if (low.includes('run date:') && !runDate) runDate = parseDate(low.split('run date:')[1]!.replace(/;/g, ' ').trim().split(/\s+/)[0])
    if (!header) {
      const next = lines[i + 1] || ''
      if (next.replace(/;/g, '').trim().startsWith('---') && cells.filter(Boolean).length >= 3) header = cells
      return
    }
    if (!line.trim() || /^[-;\s]+$/.test(line)) return
    if (cells[0]!.startsWith('*')) {
      const label = cells.slice(1).find(Boolean) || ''
      footer[label.replace(/:$/, '')] = cells.slice(1).filter(c => c && c !== label)
      return
    }
    if (!/^\d/.test(cells[0]!)) return
    const rec: Record<string, string> = {}
    header.forEach((h, j) => { rec[h.toLowerCase()] = cells[j] ?? '' })
    rows.push({ line: i + 1, cells: rec })
  })
  if (!header) throw new Error('no column header found')
  return { header, rows, footer, costingDate, runDate }
}

export function parseSe16(text: string) {
  const lines = text.split(/\r?\n/)
  const hi = lines.findIndex(l => l.includes('\t'))
  if (hi < 0) throw new Error('no table header found')
  const header = lines[hi]!.split('\t').map(h => h.trim())
  const out: { line: number, cells: Record<string, string> }[] = []
  for (let i = hi + 1; i < lines.length; i++) {
    if (!lines[i]!.trim()) continue
    const parts = lines[i]!.split('\t').map(p => p.trim())
    const rec: Record<string, string> = {}
    header.forEach((h, j) => { rec[h] = parts[j] ?? '' })
    out.push({ line: i + 1, cells: rec })
  }
  return out
}

export function readSap(dir: string) {
  const vendors = parseSe16(readText(join(dir, FILES.vendors))).map(r => ({
    vendorId: stripZeros(r.cells.LIFNR), name: toText(r.cells.NAME1), country: r.cells.LAND1 || null, currency: r.cells.WAERS || null, source: src(FILES.vendors, null, r.line),
  }))
  const materials = parseSe16(readText(join(dir, FILES.materials))).map(r => ({
    material: stripZeros(r.cells.MATNR), type: r.cells.MTART || null, description: toText(r.cells.MAKTX), uom: r.cells.MEINS || null, source: src(FILES.materials, null, r.line),
  }))
  const fx = parseSe16(readText(join(dir, FILES.fx)))
    .filter(r => (r.cells.TCURR || 'MYR') === 'MYR')
    .map((r) => {
      const ff = Number(r.cells.FFACT || 1) || 1
      const tf = Number(r.cells.TFACT || 1) || 1
      const rate = parseNumber(r.cells.UKURS)
      return { currency: r.cells.FCURR!, validFrom: sapInvertedDate(r.cells.GDATU!)!, rate: rate ? String(Number(rate) * tf / ff) : null, source: src(FILES.fx, null, r.line) }
    })
    .filter(r => r.validFrom && r.rate) as { currency: string, validFrom: string, rate: string, source: string }[]
  const costedList = parseSapList(readText(join(dir, FILES.costed)))
  const costingDate = costedList.costingDate || costedList.runDate
  if (!costingDate) throw new Error('costing date not found in the costed BOM')
  const costed = costedList.rows.map(r => ({
    product: stripZeros(r.cells.product), productDescription: toText(r.cells['product description']), itemNo: r.cells.item || null,
    material: stripZeros(r.cells.component), description: toText(r.cells['component description']),
    qty: parseNumber(r.cells.qty, true) || '0', uom: r.cells.uom || null,
    unitCost: parseNumber(r.cells['unit cost'], true) || '0', value: parseNumber(r.cells.value, true) || '0',
    currency: r.cells.crcy || 'MYR', costingDate, source: src(FILES.costed, null, r.line),
  }))
  const conditions = parseSapList(readText(join(dir, FILES.conditions))).rows.map(r => ({
    vendorId: stripZeros(r.cells.vendor), material: stripZeros(r.cells.material), price: parseNumber(r.cells['net price'], true) || '0',
    currency: r.cells.crcy || 'MYR', per: parsePer(r.cells.per) || 1, validFrom: parseDate(r.cells['valid from'])!, validTo: parseDate(r.cells['valid to']) || '9999-12-31',
    source: src(FILES.conditions, null, r.line),
  }))
  return { vendors, materials, fx, costed, costingDate, conditions }
}

// ---------------------------------------------------------------- price lists
const PRICE_COLUMNS: Record<string, string[]> = {
  date: ['eff. date', 'effective', 'eff date', 'date', 'valid from'],
  supplier: ['supplier name', 'supplier', 'vendor', 'vendor name'],
  currency: ['cur', 'ccy', 'curr', 'currency', 'crcy'],
  per: ['per', 'uom qty', 'price unit'],
  oldPrice: ['old price', 'before', 'previous price'],
  price: ['new price', 'unit price', 'after', 'price', 'net price'],
  remark: ['why', 'supplier remarks', 'reason (supplier)', 'remarks', 'reason', 'remark', 'comments'],
}

const norm = (v: CellValue) => toText(v).toLowerCase().replace(/[\s:]+$/, '')

export function mapHeader(cells: CellValue[]): Record<string, number> {
  const n = cells.map(norm)
  const found: Record<string, number> = {}
  for (const [key, names] of Object.entries(PRICE_COLUMNS)) {
    for (const name of names) {
      const idx = n.findIndex((h, i) => h === name && !Object.values(found).includes(i + 1))
      if (idx >= 0) { found[key] = idx + 1; break }
    }
  }
  return found
}

export interface PriceRow { material: string, supplierRaw: string, effective: string | null, price: string | null, currency: string | null, per: number | null, remark: string, pending: boolean, source: string }

export function readPriceList(path: string, fileName: string): PriceRow[] {
  const material = fileName.match(/PriceList_0*(\d+)/i)?.[1]
  if (!material) throw new Error('file name does not contain a material number')
  const out: PriceRow[] = []
  for (const sheet of readWorkbook(path)) {
    if (!sheet.visible) continue
    let headerRow = 0
    let map: Record<string, number> = {}
    for (let r = 1; r <= Math.min(sheet.maxRow, 30); r++) {
      const m = mapHeader(rowValues(sheet, r))
      if ((m.date && m.supplier && m.price) || (m.date && m.price && Object.keys(m).length >= 4)) { headerRow = r; map = m; break }
    }
    if (!headerRow) continue
    let last = ''
    for (let r = headerRow + 1; r <= sheet.maxRow; r++) {
      const vals = rowValues(sheet, r, 12)
      if (!vals.some(v => toText(v) !== '')) continue
      const first = toText(vals[0])
      if (/^-+\s*\d{4}\s*-+$/.test(first)) continue
      const get = (k: string) => (map[k] ? vals[map[k]! - 1] ?? null : null)
      let supplier = toText(get('supplier'))
      if (supplier) last = supplier
      else supplier = last
      const price = parseNumber(get('price'))
      const yellow = [...(sheet.rows.get(r)?.values() || [])].some(c => isYellow(c.fill))
      out.push({
        material, supplierRaw: supplier, effective: parseDate(get('date')), price, currency: toText(get('currency')).toUpperCase() || null,
        per: parsePer(get('per')), remark: toText(get('remark')), pending: yellow || price === null, source: src(fileName, sheet.name, r),
      })
    }
  }
  return out
}

// ---------------------------------------------------------------- old product BOM
const OLD_COLS: Record<string, string[]> = {
  material: ['part no', 'part no.', 'material'], description: ['part description', 'description'], qty: ['qty', 'quantity'],
  unitCost: ['unit cost (avg)', 'unit cost'], extCost: ['ext. cost', 'ext cost', 'value'], supplier: ['supplier'],
}

export function readOldBom(path: string, fileName: string) {
  const m = fileName.match(/OldBOM_FY(\d{4})_0*(\d+)/i)
  if (!m) throw new Error('file name is not OldBOM_FY<year>_<product>_...')
  const fiscalYear = m[1]!
  const product = m[2]!
  const sheets = readWorkbook(path)
  const sheet: Sheet = sheets.find(s => s.name.toLowerCase().startsWith('costing')) || sheets[0]!
  let headerRow = 0
  let costingDate: string | null = null
  let cols: Record<string, number> = {}
  for (let r = 1; r <= Math.min(sheet.maxRow, 30); r++) {
    const vals = rowValues(sheet, r, 16)
    const n = vals.map(norm)
    const ci = n.findIndex(t => t.startsWith('costing date'))
    if (ci >= 0) costingDate = vals.slice(ci + 1).map(parseDate).find(Boolean) || costingDate
    const c: Record<string, number> = {}
    for (const [k, names] of Object.entries(OLD_COLS)) { const i = n.findIndex(h => names.includes(h)); if (i >= 0) c[k] = i + 1 }
    if (c.material && c.qty && c.unitCost) { headerRow = r; cols = c; break }
  }
  if (!headerRow || !costingDate) throw new Error('costing table or costing date not found')
  const items: { material: string, description: string, qty: string, unitCost: string, extCost: string, source: string }[] = []
  const totals: { material?: string, labourPct?: string, overheadPct?: string, product?: string } = {}
  for (let r = headerRow + 1; r <= sheet.maxRow; r++) {
    const vals = rowValues(sheet, r, 16)
    const get = (k: string) => (cols[k] ? vals[cols[k]! - 1] ?? null : null)
    const mat = toText(get('material'))
    const label = toText(vals[0]).toLowerCase()
    if (/^\d+$/.test(mat)) {
      items.push({
        material: stripZeros(mat), description: toText(get('description')), qty: parseNumber(get('qty')) || '0',
        unitCost: parseNumber(get('unitCost')) || '0', extCost: parseNumber(get('extCost')) || '0', source: src(fileName, sheet.name, r),
      })
      continue
    }
    const ext = parseNumber(get('extCost'))
    const pct = label.match(/(\d+(?:\.\d+)?)\s*%/)?.[1]
    if (label.startsWith('total material')) totals.material = ext || undefined
    else if (label.startsWith('assembly labour') || label.startsWith('labour')) totals.labourPct = pct ? String(Number(pct) / 100) : undefined
    else if (label.startsWith('factory overhead') || label.startsWith('overhead')) totals.overheadPct = pct ? String(Number(pct) / 100) : undefined
    else if (label.startsWith('total product cost')) totals.product = ext || undefined
  }
  return { product, fiscalYear, costingDate, items, totals, source: fileName }
}

export function listFiles(dir: string, sub: string[], pattern: RegExp): { dir: string | null, files: string[] } {
  if (!existsSync(dir)) return { dir: null, files: [] }
  const entries = readdirSync(dir, { withFileTypes: true })
  const wanted = sub.map(s => s.toLowerCase().replace(/[\s_]/g, ''))
  const d = entries.find(e => e.isDirectory() && wanted.includes(e.name.toLowerCase().replace(/[\s_]/g, '')))
  if (!d) return { dir: null, files: [] }
  const full = join(dir, d.name)
  return { dir: full, files: readdirSync(full).filter(f => pattern.test(f) && !f.startsWith('~$')).sort() }
}
