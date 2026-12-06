// Plain-language check of the two legacy folders for the first-run page.
import { existsSync, readdirSync } from 'node:fs'
import { FILES, listFiles } from './legacy'

export function describeFolders(exportDir: string, companyDir: string) {
  const need = Object.values(FILES)
  const found = existsSync(exportDir) ? need.filter(f => readdirSync(exportDir).includes(f)) : []
  const pl = listFiles(companyDir, ['price_lists', 'Price Lists', 'PriceLists'], /^PriceList_.*\.xlsx?$/i).files.length
  const ob = listFiles(companyDir, ['Old Product Bom', 'old_product_bom', 'OldProductBom'], /^OldBOM_.*\.xlsx?$/i).files.length
  const ok = found.length >= need.length - 1 && found.includes(FILES.costed) && pl > 0 && ob > 0
  return { ok, message: `SAP export folder: ${found.length} of ${need.length} SAP files found. Company folder: ${pl} price lists and ${ob} old product BOM sheets.` }
}

