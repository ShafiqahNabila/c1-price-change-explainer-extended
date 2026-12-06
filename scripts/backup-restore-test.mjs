// PR-5 evidence: make a submission, back up, add another, restore, check the first is back
// and the second is gone. Runs against a temporary data folder. Used in CI.
import Database from 'better-sqlite3'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dataDir = mkdtempSync(join(tmpdir(), 'pce-backup-'))
const env = { ...process.env, NUXT_DATA_DIR: dataDir }
const db = new Database(join(dataDir, 'app.sqlite'))
db.exec(`CREATE TABLE submissions (id INTEGER PRIMARY KEY, reason TEXT)`)
db.prepare('INSERT INTO submissions (reason) VALUES (?)').run('made BEFORE the backup')
db.close()
execFileSync('node', ['scripts/backup.mjs'], { env, stdio: 'inherit' })
const db2 = new Database(join(dataDir, 'app.sqlite'))
db2.prepare('INSERT INTO submissions (reason) VALUES (?)').run('made AFTER the backup')
db2.close()
const backup = join(dataDir, 'backups', readdirSync(join(dataDir, 'backups'))[0])
execFileSync('node', ['scripts/restore.mjs', backup], { env, stdio: 'inherit' })
const rows = new Database(join(dataDir, 'app.sqlite'), { readonly: true }).prepare('SELECT reason FROM submissions ORDER BY id').all().map(r => r.reason)
console.log(JSON.stringify({ afterRestore: rows }))
if (rows.length !== 1 || rows[0] !== 'made BEFORE the backup') { console.error('BACKUP/RESTORE TEST FAILED'); process.exit(1) }
console.log('BACKUP/RESTORE TEST PASSED')
