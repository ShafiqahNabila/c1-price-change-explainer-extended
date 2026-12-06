// Audit trail (PR-4). Append only: the database triggers refuse UPDATE and DELETE on
// audit_log, so the application itself cannot edit or remove a record.
import { type DB, nowIso } from './db'

export interface Actor { id: number | null, email: string | null }

export function audit(db: DB, actor: Actor, action: string, opts: { entity?: string, entityId?: string | number, oldValue?: unknown, newValue?: unknown, reason?: string | null, requestId?: string } = {}) {
  const j = (v: unknown) => (v === undefined || v === null ? null : typeof v === 'string' ? v : JSON.stringify(v))
  db.prepare(`INSERT INTO audit_log (at, actor_id, actor_email, action, entity, entity_id, old_value, new_value, reason, request_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(nowIso(), actor.id, actor.email, action, opts.entity ?? null,
    opts.entityId === undefined ? null : String(opts.entityId), j(opts.oldValue), j(opts.newValue), opts.reason ?? null, opts.requestId ?? null)
}
