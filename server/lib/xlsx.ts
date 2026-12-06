// Minimal read-only .xlsx reader (no dependency with known vulnerabilities).
// Reads cell values, the cached result of formula cells (formulas are never evaluated),
// date formats, fill colours and sheet visibility. Size limits guard against zip bombs.
import { unzipSync, strFromU8 } from 'fflate'
import { readFileSync, statSync } from 'node:fs'

export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_UNZIPPED_BYTES = 80 * 1024 * 1024

export type CellValue = string | number | boolean | Date | null
export interface Cell { v: CellValue, formula: boolean, fill: string | null }
export interface Sheet { name: string, visible: boolean, rows: Map<number, Map<number, Cell>>, maxRow: number }

function decode(s: string): string {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&')
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`))
  return m ? decode(m[1]!) : null
}

function texts(xml: string): string {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => decode(m[1]!)).join('')
}

export function colIndex(ref: string): number {
  let n = 0
  for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}

function excelDate(serial: number): Date {
  return new Date(Math.round((serial - 25569) * 86400 * 1000))
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47])

export function readWorkbook(path: string): Sheet[] {
  const size = statSync(path).size
  if (size > MAX_FILE_BYTES) throw new Error(`file is larger than ${MAX_FILE_BYTES} bytes`)
  if (size === 0) throw new Error('file is empty')
  let total = 0
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(new Uint8Array(readFileSync(path)), {
      filter: (f) => {
        total += f.originalSize
        if (total > MAX_UNZIPPED_BYTES) throw new Error('workbook expands too much, refused')
        return f.name.endsWith('.xml') || f.name.endsWith('.rels')
      },
    })
  }
  catch (e) {
    throw new Error(`not a valid Excel file (${(e as Error).message})`, { cause: e })
  }
  const get = (n: string) => (files[n] ? strFromU8(files[n]!) : '')

  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]!))

  // styles: which xf index is a date format, and which fill colour it has
  const styles = get('xl/styles.xml')
  const customDate = new Set<number>()
  for (const m of styles.matchAll(/<numFmt\s[^>]*\/>/g)) {
    const id = Number(attr(m[0], 'numFmtId'))
    const code = (attr(m[0], 'formatCode') || '').toLowerCase().replace(/"[^"]*"/g, '')
    if (/[dmy]/.test(code) && !/^\[?[$a-z]*\]?#/.test(code)) customDate.add(id)
  }
  const fills = [...(styles.match(/<fills[^>]*>([\s\S]*?)<\/fills>/)?.[1] || '').matchAll(/<fill>([\s\S]*?)<\/fill>|<fill\/>/g)]
    .map((m) => {
      const inner = m[1] || ''
      if (!/patternType="solid"/.test(inner)) return null
      const fg = inner.match(/<fgColor[^>]*rgb="([0-9A-Fa-f]{6,8})"/)
      return fg ? fg[1]!.slice(-6).toUpperCase() : null
    })
  const xfs = [...(styles.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] || '').matchAll(/<xf\s[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)]
    .map(m => ({ numFmt: Number(attr(m[0], 'numFmtId') || 0), fill: Number(attr(m[0], 'fillId') || 0) }))

  const wb = get('xl/workbook.xml')
  const rels = get('xl/_rels/workbook.xml.rels')
  const relTarget = new Map([...rels.matchAll(/<Relationship\s[^>]*\/>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')]))
  const sheets: Sheet[] = []
  for (const m of wb.matchAll(/<sheet\s[^>]*\/>/g)) {
    const name = attr(m[0], 'name') || ''
    const state = attr(m[0], 'state')
    const rid = attr(m[0], 'r:id')
    let target = relTarget.get(rid) || ''
    target = target.startsWith('/') ? target.slice(1) : `xl/${target}`
    const xml = get(target)
    const rows = new Map<number, Map<number, Cell>>()
    let maxRow = 0
    for (const cm of xml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = ` ${cm[1]}`
      const body = cm[2] || ''
      const ref = attr(tag, 'r')
      if (!ref) continue
      const row = Number(ref.replace(/[A-Z]+/g, ''))
      const col = colIndex(ref)
      const t = attr(tag, 't')
      const s = Number(attr(tag, 's') || 0)
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      let v: CellValue = null
      if (t === 's' && raw !== undefined) v = shared[Number(raw)] ?? ''
      else if (t === 'inlineStr') v = texts(body)
      else if (t === 'str') v = raw !== undefined ? decode(raw) : null
      else if (t === 'b') v = raw === '1'
      else if (t === 'e') v = null
      else if (raw !== undefined) {
        const n = Number(raw)
        const xf = xfs[s]
        v = xf && (BUILTIN_DATE_FORMATS.has(xf.numFmt) || customDate.has(xf.numFmt)) ? excelDate(n) : n
      }
      const xf = xfs[s]
      const fill = xf ? fills[xf.fill] ?? null : null
      if (!rows.has(row)) rows.set(row, new Map())
      rows.get(row)!.set(col, { v, formula: /<f[\s>/]/.test(body), fill })
      if (row > maxRow) maxRow = row
    }
    sheets.push({ name, visible: !state || state === 'visible', rows, maxRow })
  }
  return sheets
}

export function rowValues(sheet: Sheet, row: number, width = 0): CellValue[] {
  const r = sheet.rows.get(row)
  const n = Math.max(width, r ? Math.max(0, ...r.keys()) : 0)
  const out: CellValue[] = []
  for (let c = 1; c <= n; c++) out.push(r?.get(c)?.v ?? null)
  return out
}

export function isYellow(rgb: string | null): boolean {
  if (!rgb) return false
  const r = parseInt(rgb.slice(0, 2), 16)
  const g = parseInt(rgb.slice(2, 4), 16)
  const b = parseInt(rgb.slice(4, 6), 16)
  return r > 200 && g > 190 && b < r - 25
}
