import { getDb } from './db'
import { nowIso } from './money'

export interface AuditEntry {
  userId?: number | null
  username?: string | null
  action: string
  entityType?: string | null
  entityId?: number | null
  details?: unknown
}

export function audit(entry: AuditEntry): void {
  try {
    getDb()
      .prepare(
        'INSERT INTO audit_logs (user_id, username, action, entity_type, entity_id, details, created_at) VALUES (?,?,?,?,?,?,?)'
      )
      .run(
        entry.userId ?? null,
        entry.username ?? null,
        entry.action,
        entry.entityType ?? null,
        entry.entityId ?? null,
        entry.details === undefined ? null : JSON.stringify(entry.details).slice(0, 8000),
        nowIso()
      )
  } catch {
    // audit must never break business operations
  }
}
