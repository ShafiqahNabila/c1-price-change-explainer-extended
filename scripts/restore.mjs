// Restore (PR-5): replace the database with a backup. STOP THE APP FIRST.
//   node scripts/restore.mjs <backup-file>
//   docker compose stop app && docker compose run --rm app node scripts/restore.mjs /data/backups/<file> && docker compose start app
import Database from 'better-sqlite3'
import { copyFileSync, existsSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

const file = process.argv[2]
if (!file || !existsSync(file)) { console.error('Usage: node scripts/restore.mjs <backup-file>'); process.exit(1) }
const check = new Database(file, { readonly: true })
const ok = check.prepare('PRAGMA integrity_check').get().integrity_check
const n = check.prepare('SELECT COUNT(*) AS n FROM submissions').get().n
check.close()
if (ok !== 'ok') { console.error(`Backup failed its integrity check: ${ok}`); process.exit(1) }
const target = join(resolve(process.env.NUXT_DATA_DIR || './.data'), 'app.sqlite')
if (existsSync(target)) renameSync(target, `${target}.before-restore-${Date.now()}`)
for (const ext of ['-wal', '-shm']) rmSync(`${target}${ext}`, { force: true })
copyFileSync(file, target)
console.log(JSON.stringify({ msg: 'restored', from: file, to: target, submissions: n }))
