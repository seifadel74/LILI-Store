import type { SessionUser } from '../shared/types'
import { getUserById, hasPermission } from './authService'

let current: SessionUser | null = null

export function setSession(user: SessionUser | null): void {
  current = user
}

export function getSession(): SessionUser | null {
  if (!current) return null
  // revalidate user still exists & active
  const u = getUserById(current.id)
  if (!u || !u.active) {
    current = null
    return null
  }
  return current
}

export function requireUser(): SessionUser {
  const u = getSession()
  if (!u) throw new Error('Not authenticated')
  return u
}

export function requirePermission(perm: string): SessionUser {
  const u = requireUser()
  if (!hasPermission(u.id, perm as never)) throw new Error(`Permission denied: ${perm}`)
  return u
}
