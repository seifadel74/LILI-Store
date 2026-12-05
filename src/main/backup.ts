import { getDb, getDbPath, closeDatabase } from './db'
import { requirePermission } from './session'
import { audit } from './audit'
import { getSetting } from './settings'
import fs from 'fs'
import path from 'path'
import Database from 'better-sqlite3'
import type { BackupInfo } from '../shared/types'

function backupDir(): string {
  const custom = getSetting('backup_path')
  if (custom) return custom
  return path.join(path.dirname(getDbPath()), 'backups')
}

function backupFileName(): string {
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  return `lilipos-backup-${ts}.db`
}

export async function createBackup(kind: 'manual' | 'auto' | 'pre-migration' = 'manual'): Promise<BackupInfo> {
  const user = requirePermission('backup.manage')
  const d = getDb()
  const dir = backupDir()
  fs.mkdirSync(dir, { recursive: true })
  const filePath = path.join(dir, backupFileName())

  // SQLite online backup API — consistent snapshot, handles WAL safely
  await d.backup(filePath)
  const size = fs.statSync(filePath).size
  const now = new Date().toISOString()
  const info = d
    .prepare('INSERT INTO backups (file_path, file_size, kind, created_at) VALUES (?,?,?,?)')
    .run(filePath, size, kind, now)
  audit({ userId: user.id, username: user.username, action: `backup.${kind}`, entityType: 'backup', entityId: Number(info.lastInsertRowid), details: { filePath, size } })
  pruneBackups()
  return { id: Number(info.lastInsertRowid), filePath, fileSize: size, createdAt: now, kind }
}

export function listBackups(): BackupInfo[] {
  requirePermission('backup.manage')
  const rows = getDb().prepare('SELECT * FROM backups ORDER BY id DESC LIMIT 100').all() as {
    id: number; file_path: string; file_size: number; kind: string; created_at: string
  }[]
  return rows.map((r) => ({ id: r.id, filePath: r.file_path, fileSize: r.file_size, createdAt: r.created_at, kind: r.kind as BackupInfo['kind'] }))
}

function pruneBackups(): void {
  const retention = parseInt(getSetting('backup_retention', '30'), 10) || 30
  const cutoff = Date.now() - retention * 86400000
  const d = getDb()
  const old = d.prepare('SELECT id, file_path FROM backups WHERE created_at < ?').all(new Date(cutoff).toISOString()) as { id: number; file_path: string }[]
  for (const b of old) {
    try { fs.unlinkSync(b.file_path) } catch { /* ignore */ }
    d.prepare('DELETE FROM backups WHERE id=?').run(b.id)
  }
}

export function validateBackup(filePath: string): { ok: boolean; error?: string } {
  requirePermission('backup.manage')
  try {
    if (!fs.existsSync(filePath)) return { ok: false, error: 'File not found' }
    const test = new Database(filePath, { readonly: true, fileMustExist: true })
    try {
      const r = test.pragma('integrity_check') as { integrity_check: string }[]
      const ok = r.every((x) => x.integrity_check === 'ok')
      if (!ok) return { ok: false, error: 'Integrity check failed' }
      // Must actually be a LiliPOS database, not just any valid SQLite file
      const hasAppTables = test
        .prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name IN ('sales_invoices','products','settings')")
        .get() as { c: number }
      if (hasAppTables.c < 3) return { ok: false, error: 'Not a LiliPOS database file' }
      return { ok: true }
    } finally {
      test.close()
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
}

/**
 * Restore database from a backup file. Creates a safety backup of the
 * current DB first. Caller must restart the app afterwards.
 */
export async function restoreBackup(filePath: string): Promise<{ ok: boolean; error?: string; restartRequired?: boolean }> {
  const user = requirePermission('backup.manage')
  const check = validateBackup(filePath)
  if (!check.ok) return { ok: false, error: check.error }

  const currentPath = getDbPath()
  const safetyPath = path.join(path.dirname(currentPath), `safety-before-restore-${Date.now()}.db`)

  // safety copy via sqlite online backup
  await getDb().backup(safetyPath)

  audit({ userId: user.id, username: user.username, action: 'backup.restored', entityType: 'backup', details: { filePath, safetyPath } })

  // Close the DB so the file can be replaced on Windows. Remove any leftover
  // WAL/SHM sidecars first so stale frames can't corrupt the restored DB.
  closeDatabase()
  for (const ext of ['-wal', '-shm']) {
    try { fs.unlinkSync(currentPath + ext) } catch { /* ignore */ }
  }
  fs.copyFileSync(filePath, currentPath)
  return { ok: true, restartRequired: true }
}

export async function maybeAutoBackup(): Promise<void> {
  const freq = getSetting('backup_frequency', 'daily')
  if (freq === 'manual') return
  const d = getDb()
  const last = d.prepare("SELECT created_at FROM backups WHERE kind='auto' ORDER BY id DESC LIMIT 1").get() as { created_at: string } | undefined
  const now = Date.now()
  const interval = freq === 'daily' ? 86400000 : freq === 'weekly' ? 7 * 86400000 : 30 * 86400000
  if (last && now - new Date(last.created_at).getTime() < interval) return
  try {
    const dir = backupDir()
    fs.mkdirSync(dir, { recursive: true })
    const filePath = path.join(dir, backupFileName())
    await d.backup(filePath)
    const size = fs.statSync(filePath).size
    d.prepare('INSERT INTO backups (file_path, file_size, kind, created_at) VALUES (?,?,?,?)').run(filePath, size, 'auto', new Date().toISOString())
    pruneBackups()
  } catch {
    // non-fatal
  }
}
