// Cleaning helpers for the legacy files (ported from Scenario 1, same rules).

export function toText(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return isoDate(v) || ''
  // eslint-disable-next-line no-control-regex
  return String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function isoDate(d: Date): string | null {
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

/** Numbers as written in the files: 'CNY 3.74', '+6.0%', SAP '3,45-' and '1.000' with decimalComma. */
export function parseNumber(v: unknown, decimalComma = false): string | null {
  if (v === null || v === undefined || typeof v === 'boolean') return null
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null
  let t = toText(v)
  if (!t || t === '-' || t === '--') return null
  let neg = false
  if (t.endsWith('-')) { neg = true; t = t.slice(0, -1) }
  if (t.startsWith('-')) { neg = true; t = t.slice(1) }
  t = t.replace(/^\+/, '').replace(/^[A-Za-z]{3}\s*/, '').replace('%', '').trim()
  t = decimalComma ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(t)) return null
  return (neg ? '-' : '') + t
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

function mk(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Dates as written in the files. Numeric dates are day-first (01/10/2025 = 1 October 2025). */
export function parseDate(v: unknown): string | null {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return isoDate(v)
  const t = toText(v)
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (m) {
    let y = Number(m[3])
    if (y < 100) y += 2000
    return mk(y, Number(m[2]), Number(m[1]))
  }
  m = t.match(/^(\d{1,2})[- ]([A-Za-z]{3})[A-Za-z]*[- ](\d{2,4})$/)
  if (m) {
    let y = Number(m[3])
    if (y < 100) y += 2000
    const mo = MONTHS[m[2]!.toLowerCase()]
    return mo ? mk(y, mo, Number(m[1])) : null
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return mk(Number(m[1]), Number(m[2]), Number(m[3]))
  m = t.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (m) return mk(Number(m[1]), Number(m[2]), Number(m[3]))
  return null
}

/** SAP TCURR stores dates as 99999999 - YYYYMMDD. */
export function sapInvertedDate(g: string): string | null {
  const n = Number(g)
  return Number.isFinite(n) ? parseDate(String(99999999 - n)) : null
}

export function stripZeros(code: unknown): string {
  let t = toText(code)
  if (typeof code === 'number' && Number.isInteger(code)) t = String(code)
  return t.replace(/^0+/, '') || t
}

export function parsePer(v: unknown): number | null {
  const t = toText(v).toLowerCase()
  if (!t) return null
  if (['pc', 'pcs', 'ea', 'each', 'unit'].includes(t)) return 1
  const n = Number(/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null
}

const SUFFIXES = new Set(['SDN', 'BHD', 'CO', 'LTD', 'INC', 'GMBH', 'JSC', 'PLC', 'LLC', 'CORP', 'BERHAD'])

export function nameTokens(name: string): string[] {
  return toText(name).toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(t => t && !SUFFIXES.has(t))
}

function similarity(a: string, b: string): number {
  // Dice coefficient on bigrams
  const grams = (s: string) => { const g: string[] = []; for (let i = 0; i < s.length - 1; i++) g.push(s.slice(i, i + 2)); return g }
  const ga = grams(a)
  const gb = grams(b)
  if (!ga.length || !gb.length) return 0
  const pool = [...gb]
  let hit = 0
  for (const g of ga) { const i = pool.indexOf(g); if (i >= 0) { hit++; pool.splice(i, 1) } }
  return (2 * hit) / (ga.length + gb.length)
}

/** Matches free-typed supplier names ('Ho Chi', 'Bintang Supplies') to the SAP vendor master. */
export class SupplierMatcher {
  private tokens: Map<string, string[]>
  constructor(vendors: Map<string, string>) {
    this.tokens = new Map([...vendors].map(([id, n]) => [id, nameTokens(n)]))
  }

  match(raw: string): { vendorId: string | null, method: 'exact' | 'prefix' | 'fuzzy' | 'none' } {
    const t = nameTokens(raw)
    if (!t.length) return { vendorId: null, method: 'none' }
    for (const [id, vt] of this.tokens) if (vt.join(' ') === t.join(' ')) return { vendorId: id, method: 'exact' }
    const prefix = [...this.tokens].filter(([, vt]) => vt.slice(0, t.length).join(' ') === t.join(' '))
    if (prefix.length === 1) return { vendorId: prefix[0]![0], method: 'prefix' }
    let best: string | null = null
    let score = 0
    for (const [id, vt] of this.tokens) {
      const s = similarity(t.join(' '), vt.join(' '))
      if (s > score) { score = s; best = id }
    }
    return score >= 0.85 ? { vendorId: best, method: 'fuzzy' } : { vendorId: null, method: 'none' }
  }
}
