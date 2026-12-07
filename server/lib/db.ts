// SQLite database with versioned migrations (PR-3). The file lives in NUXT_DATA_DIR,
// which is a Docker volume, so data survives restarts. Money is stored as TEXT holding
// an exact decimal string (never a floating point number), always with its currency.
import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { getConfig } from './config'

export type DB = Database.Database

export const MIGRATIONS: { version: number, name: string, sql: string }[] = [
  {
    version: 1,
    name: 'initial schema',
    sql: `
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('supplier','item_manager','procurement','admin')),
  vendor_id TEXT,
  password_hash TEXT NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  CHECK (role <> 'supplier' OR vendor_id IS NOT NULL)
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  csrf TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- legacy data, imported read-only from the SAP export files and the company Excel files
CREATE TABLE vendors (vendor_id TEXT PRIMARY KEY, name TEXT NOT NULL, country TEXT, currency TEXT, source TEXT NOT NULL);
CREATE TABLE materials (material TEXT PRIMARY KEY, type TEXT, description TEXT NOT NULL, uom TEXT, source TEXT NOT NULL);
CREATE TABLE fx_rates (currency TEXT NOT NULL, valid_from TEXT NOT NULL, rate TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY (currency, valid_from));
CREATE TABLE costed_bom (
  product TEXT NOT NULL, product_description TEXT NOT NULL, item_no TEXT, material TEXT NOT NULL, description TEXT,
  qty TEXT NOT NULL, uom TEXT, unit_cost TEXT NOT NULL, value TEXT NOT NULL, currency TEXT NOT NULL, costing_date TEXT NOT NULL,
  source TEXT NOT NULL, PRIMARY KEY (product, material)
);
CREATE TABLE sap_conditions (
  vendor_id TEXT NOT NULL, material TEXT NOT NULL, price TEXT NOT NULL, currency TEXT NOT NULL, per INTEGER NOT NULL,
  valid_from TEXT NOT NULL, valid_to TEXT NOT NULL, source TEXT NOT NULL, PRIMARY KEY (vendor_id, material, valid_from)
);
CREATE TABLE legacy_prices (
  id INTEGER PRIMARY KEY, material TEXT NOT NULL, vendor_id TEXT, supplier_raw TEXT NOT NULL, effective TEXT,
  price TEXT, currency TEXT, per INTEGER, remark TEXT, pending INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL
);
CREATE INDEX legacy_prices_mat ON legacy_prices(material, vendor_id);
CREATE TABLE old_bom (
  product TEXT NOT NULL, material TEXT NOT NULL, description TEXT, qty TEXT NOT NULL, unit_cost TEXT NOT NULL,
  ext_cost TEXT NOT NULL, costing_date TEXT NOT NULL, fiscal_year TEXT, source TEXT NOT NULL, PRIMARY KEY (product, material)
);
CREATE TABLE old_bom_totals (product TEXT PRIMARY KEY, material TEXT NOT NULL, labour_pct TEXT, overhead_pct TEXT, product_cost TEXT, source TEXT NOT NULL);
CREATE TABLE import_runs (id INTEGER PRIMARY KEY, started_at TEXT NOT NULL, finished_at TEXT, status TEXT NOT NULL, summary TEXT);
CREATE TABLE import_issues (id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL, source TEXT);

-- the new system's own data
CREATE TABLE submissions (
  id INTEGER PRIMARY KEY,
  vendor_id TEXT NOT NULL,
  material TEXT NOT NULL,
  price TEXT NOT NULL,
  currency TEXT NOT NULL,
  per INTEGER NOT NULL CHECK (per IN (1,100,1000)),
  effective_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','withdrawn')),
  previous_price TEXT,
  previous_currency TEXT,
  previous_per INTEGER,
  change_pct TEXT,
  flagged INTEGER NOT NULL DEFAULT 0,
  flag_reason TEXT,
  unknown_in_sap INTEGER NOT NULL DEFAULT 0,
  submitted_by INTEGER NOT NULL REFERENCES users(id),
  submitted_at TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  decision_reason TEXT,
  exported_at TEXT
);
CREATE UNIQUE INDEX one_pending_per_item_date ON submissions(vendor_id, material, effective_date) WHERE status = 'pending';
CREATE INDEX submissions_status ON submissions(status, submitted_at);

-- audit trail (PR-4): append only. The triggers make UPDATE and DELETE impossible.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  at TEXT NOT NULL,
  actor_id INTEGER,
  actor_email TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  old_value TEXT,
  new_value TEXT,
  reason TEXT,
  request_id TEXT
);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

CREATE TABLE ai_calls (
  id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER, product TEXT, model TEXT, prompt_version TEXT,
  status TEXT NOT NULL, tokens_in INTEGER, tokens_out INTEGER, latency_ms INTEGER, cost_usd TEXT, error TEXT, request_id TEXT
);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER, role TEXT, message TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0);
`,
  },
  {
    version: 2,
    name: 'keep the AI answer in the run log',
    sql: `ALTER TABLE ai_calls ADD COLUMN output TEXT;`,
  },
]

let instance: DB | null = null

export function openDb(file: string): DB {
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  migrate(db)
  return db
}

export function migrate(db: DB): number {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)')
  const done = new Set((db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map(r => r.version))
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue
    db.transaction(() => {
      db.exec(m.sql)
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(m.version, m.name, new Date().toISOString())
    })()
  }
  return Math.max(0, ...MIGRATIONS.map(m => m.version))
}

export function dbPath(): string {
  return join(getConfig().dataDir, 'app.sqlite')
}

export function getDb(): DB {
  if (!instance) {
    mkdirSync(getConfig().dataDir, { recursive: true })
    instance = openDb(dbPath())
  }
  return instance
}

export function setDb(db: DB | null) {
  instance = db
}

export function closeDb() {
  if (instance) {
    instance.close()
    instance = null
  }
}

export function nowIso() {
  return new Date().toISOString()
}
