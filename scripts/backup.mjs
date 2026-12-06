// Backup (PR-5): consistent online copy of the SQLite database using SQLite's backup API.
//   node scripts/backup.mjs            -> <NUXT_DATA_DIR>/backups/app-<timestamp>.sqlite
//   docker compose exec app node scripts/backup.mjs
import Database from 'better-sqlite3'
import { mkdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const dataDir = resolve(process.env.NUXT_DATA_DIR || './.data')
const src = join(dataDir, 'app.sqlite')
const dir = resolve(process.env.BACKUP_DIR || join(dataDir, 'backups'))
mkdirSync(dir, { recursive: true })
const out = join(dir, `app-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`)
const db = new Database(src, { readonly: true, fileMustExist: true })
await db.backup(out)
const n = new Database(out, { readonly: true }).prepare('SELECT COUNT(*) AS n FROM submissions').get().n
db.close()
console.log(JSON.stringify({ msg: 'backup written', file: out, bytes: statSync(out).size, submissions: n }))
