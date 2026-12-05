import { getDb } from './db'
import { hashPassword, verifyPassword } from './auth'
import { audit } from './audit'
import { getSettingBool } from './settings'
import { requirePermission } from './session'
import type { SessionUser, User } from '../shared/types'
import { nowIso } from './money'

interface UserRow {
  id: number
  username: string
  password_hash: string
  display_name: string
  role: 'admin' | 'cashier'
  active: number
  can_return: number
  created_at: string
}

function toUser(r: UserRow): User {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    role: r.role,
    active: !!r.active,
    canReturn: !!r.can_return,
    createdAt: r.created_at
  }
}

export function hasUsers(): boolean {
  const r = getDb().prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }
  return r.c > 0
}

export function setupFirstAdmin(input: { username: string; password: string; displayName: string }): User {
  const d = getDb()
  if (hasUsers()) throw new Error('Setup already completed')
  const info = d
    .prepare("INSERT INTO users (username, password_hash, display_name, role, active, can_return) VALUES (?,?,?,'admin',1,1)")
    .run(input.username, hashPassword(input.password), input.displayName)
  audit({ action: 'setup.admin_created', entityType: 'user', entityId: Number(info.lastInsertRowid), username: input.username })
  return toUser(d.prepare('SELECT * FROM users WHERE id=?').get(Number(info.lastInsertRowid)) as UserRow)
}

// Simple in-memory login throttling: after 5 failures within 10 minutes the
// username is locked for 60 seconds. Resets on success or after the window.
const loginFailures = new Map<string, { count: number; first: number; lockedUntil: number }>()
const MAX_FAILURES = 5
const WINDOW_MS = 10 * 60 * 1000
const LOCK_MS = 60 * 1000

function checkLoginThrottle(username: string): void {
  const f = loginFailures.get(username.toLowerCase())
  if (!f) return
  const now = Date.now()
  if (f.lockedUntil > now) {
    const secs = Math.ceil((f.lockedUntil - now) / 1000)
    throw new Error(`Too many failed attempts. Try again in ${secs}s`)
  }
  if (now - f.first > WINDOW_MS) loginFailures.delete(username.toLowerCase())
}

function recordLoginFailure(username: string): void {
  const key = username.toLowerCase()
  const now = Date.now()
  const f = loginFailures.get(key)
  if (!f || now - f.first > WINDOW_MS) {
    loginFailures.set(key, { count: 1, first: now, lockedUntil: 0 })
    return
  }
  f.count += 1
  if (f.count >= MAX_FAILURES) f.lockedUntil = now + LOCK_MS
}

export function login(username: string, password: string): SessionUser {
  checkLoginThrottle(username)
  const d = getDb()
  const row = d.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username) as UserRow | undefined
  audit({ username, action: 'auth.login_attempt' })
  if (!row || !row.active) { recordLoginFailure(username); throw new Error('Invalid credentials') }
  if (!verifyPassword(password, row.password_hash)) { recordLoginFailure(username); throw new Error('Invalid credentials') }
  loginFailures.delete(username.toLowerCase())
  audit({ userId: row.id, username: row.username, action: 'auth.login_success' })
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    permissions: permissionsFor(row)
  }
}

export function getUserById(id: number): User | null {
  const row = getDb().prepare('SELECT * FROM users WHERE id=?').get(id) as UserRow | undefined
  return row ? toUser(row) : null
}

export function listUsers(): User[] {
  requirePermission('users.manage')
  const rows = getDb().prepare('SELECT * FROM users ORDER BY id').all() as UserRow[]
  return rows.map(toUser)
}

export function createUser(input: {
  username: string
  password?: string
  displayName: string
  role: 'admin' | 'cashier'
  active: boolean
  canReturn: boolean
}): User {
  requirePermission('users.manage')
  const d = getDb()
  const existing = d.prepare('SELECT id FROM users WHERE username=? COLLATE NOCASE').get(input.username)
  if (existing) throw new Error('Username already exists')
  const password = input.password || Math.random().toString(36).slice(2) + 'Aa1!'
  const info = d
    .prepare('INSERT INTO users (username, password_hash, display_name, role, active, can_return) VALUES (?,?,?,?,?,?)')
    .run(input.username, hashPassword(password), input.displayName, input.role, input.active ? 1 : 0, input.canReturn ? 1 : 0)
  audit({ action: 'user.created', entityType: 'user', entityId: Number(info.lastInsertRowid) })
  return toUser(d.prepare('SELECT * FROM users WHERE id=?').get(Number(info.lastInsertRowid)) as UserRow)
}

export function updateUser(id: number, patch: Partial<{ username: string; password: string; displayName: string; role: 'admin' | 'cashier'; active: boolean; canReturn: boolean }>): void {
  requirePermission('users.manage')
  const d = getDb()
  const existing = d.prepare('SELECT * FROM users WHERE id=?').get(id) as UserRow | undefined
  if (!existing) throw new Error('User not found')
  if (patch.username && patch.username.toLowerCase() !== existing.username.toLowerCase()) {
    const dup = d.prepare('SELECT id FROM users WHERE username=? COLLATE NOCASE').get(patch.username)
    if (dup) throw new Error('Username already exists')
  }
  d.prepare(
    'UPDATE users SET username=?, display_name=?, role=?, active=?, can_return=?, password_hash=COALESCE(?, password_hash) WHERE id=?'
  ).run(
    patch.username ?? existing.username,
    patch.displayName ?? existing.display_name,
    patch.role ?? existing.role,
    (patch.active ?? !!existing.active) ? 1 : 0,
    (patch.canReturn ?? !!existing.can_return) ? 1 : 0,
    patch.password ? hashPassword(patch.password) : null,
    id
  )
  audit({ action: 'user.updated', entityType: 'user', entityId: id, details: patch })
}

export function changePassword(userId: number, currentPassword: string, newPassword: string): void {
  const d = getDb()
  const row = d.prepare('SELECT password_hash FROM users WHERE id=?').get(userId) as { password_hash: string } | undefined
  if (!row) throw new Error('User not found')
  if (!verifyPassword(currentPassword, row.password_hash)) throw new Error('Current password is incorrect')
  d.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(newPassword), userId)
  audit({ userId, action: 'user.password_changed', entityType: 'user', entityId: userId })
}

export function deleteUser(id: number, actorId: number): void {
  requirePermission('users.manage')
  if (id === actorId) throw new Error('Cannot delete your own account')
  const d = getDb()
  const adminCount = d.prepare("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND active=1").get() as { c: number }
  const target = d.prepare('SELECT role FROM users WHERE id=?').get(id) as { role: string } | undefined
  if (target?.role === 'admin' && adminCount.c <= 1) throw new Error('Cannot delete the last active admin')
  d.prepare('DELETE FROM users WHERE id=?').run(id)
  audit({ userId: actorId, action: 'user.deleted', entityType: 'user', entityId: id })
}

// ---- Permissions ----

export const PERMISSIONS = {
  'pos.use': 'Use POS / sales screen',
  'pos.price_override': 'Override item prices at POS',
  'sales.view': 'View sales invoices',
  'sales.void': 'Void sales invoices',
  'sales.return': 'Process sales returns',
  'products.view': 'View products',
  'products.manage': 'Manage products',
  'inventory.view': 'View inventory',
  'inventory.adjust': 'Adjust stock',
  'purchases.view': 'View purchases',
  'purchases.manage': 'Manage purchases',
  'suppliers.manage': 'Manage suppliers',
  'expenses.manage': 'Manage expenses',
  'reports.view': 'View reports',
  'reports.financial': 'View financial reports',
  'users.manage': 'Manage users',
  'settings.manage': 'Manage settings',
  'backup.manage': 'Backup & restore',
  'audit.view': 'View audit logs'
} as const

export type Permission = keyof typeof PERMISSIONS

const CASHIER_DEFAULTS: Permission[] = ['pos.use', 'sales.view', 'products.view', 'inventory.view']

function permissionsFor(row: UserRow): string[] {
  if (row.role === 'admin') return Object.keys(PERMISSIONS)
  const perms = new Set<string>(CASHIER_DEFAULTS)
  if (row.can_return || getSettingBool('allow_cashier_returns')) perms.add('sales.return')
  return [...perms]
}

export function getPermissionsForUserId(userId: number): string[] {
  const row = getDb().prepare('SELECT * FROM users WHERE id=?').get(userId) as UserRow | undefined
  return row ? permissionsFor(row) : []
}

export function hasPermission(userId: number, perm: Permission): boolean {
  const row = getDb().prepare('SELECT role, can_return FROM users WHERE id=? AND active=1').get(userId) as
    | { role: string; can_return: number }
    | undefined
  if (!row) return false
  if (row.role === 'admin') return true
  if (CASHIER_DEFAULTS.includes(perm as Permission)) return true
  if (perm === 'sales.return' && (row.can_return || getSettingBool('allow_cashier_returns'))) return true
  return false
}

export { nowIso }
