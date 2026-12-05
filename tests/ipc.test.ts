import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import fs from 'fs'
import os from 'os'
import path from 'path'

// Capture every ipcMain.handle registration so tests can invoke the REAL
// handlers exactly as the renderer would — no re-implementation.
const handlers = vi.hoisted(() => new Map<string, (e: unknown, ...args: unknown[]) => Promise<{ ok: boolean; data?: unknown; error?: string }>>())

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (e: unknown, ...args: unknown[]) => Promise<unknown>) => handlers.set(channel, fn as never)
  },
  dialog: {},
  BrowserWindow: class {},
  app: {
    getVersion: () => '0.0.0-test',
    getPath: () => os.tmpdir(),
    relaunch: () => {},
    exit: () => {}
  }
}))

import { openDatabase, closeDatabase } from '../src/main/db'
import * as auth from '../src/main/authService'
import { setSession } from '../src/main/session'
import { registerIpc } from '../src/main/ipc'
import { getAllSettings } from '../src/main/settings'
import type { SettingsData } from '../src/shared/types'

let tmpDir: string

function call(channel: string, ...args: unknown[]) {
  const h = handlers.get(channel)
  if (!h) throw new Error(`No handler registered for ${channel}`)
  return h(null, ...args)
}

function asAdmin() { setSession(auth.login('admin', 'admin123')) }
function asCashier() { setSession(auth.login('cash', 'cash123')) }
function asNone() { setSession(null) }

beforeAll(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lili-ipc-'))
  openDatabase(path.join(tmpDir, 'ipc.db'))
  auth.setupFirstAdmin({ username: 'admin', password: 'admin123', displayName: 'Admin' })
  asAdmin()
  auth.createUser({ username: 'cash', password: 'cash123', displayName: 'Cash', role: 'cashier', active: true, canReturn: false })
  registerIpc(() => null)
})

afterAll(() => {
  closeDatabase()
  fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('IPC: settings.save authorization', () => {
  const base = (): SettingsData => ({ ...getAllSettings() })

  it('rejects unauthenticated callers', async () => {
    asNone()
    const r = await call('settings.save', base())
    expect(r.ok).toBe(false)
  })

  it('cashier CAN change language only', async () => {
    asCashier()
    const s = { ...base(), language: 'en' as const }
    const r = await call('settings.save', s)
    expect(r.ok).toBe(true)
    expect((r.data as SettingsData).language).toBe('en')
    // restore
    await call('settings.save', { ...base(), language: 'ar' })
  })

  it.each([
    ['storeNameEn', (s: SettingsData) => ({ ...s, storeNameEn: 'Hacked Store' })],
    ['currency', (s: SettingsData) => ({ ...s, currency: 'USD' })],
    ['taxRate', (s: SettingsData) => ({ ...s, taxRate: 99 })],
    ['backupPath', (s: SettingsData) => ({ ...s, backupPath: 'C:\\evil' })],
    ['paymentMethods', (s: SettingsData) => ({ ...s, paymentMethods: ['crypto'] })],
    ['allowNegativeStock', (s: SettingsData) => ({ ...s, allowNegativeStock: true })],
    ['storePhone', (s: SettingsData) => ({ ...s, storePhone: '000' })]
  ])('cashier CANNOT change %s', async (_field, mutate) => {
    asCashier()
    const r = await call('settings.save', mutate(base()))
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/Permission denied/)
  })

  it('admin retains full settings access', async () => {
    asAdmin()
    const s = { ...base(), storeNameEn: 'Lili Market', taxRate: 14 }
    const r = await call('settings.save', s)
    expect(r.ok).toBe(true)
    const after = getAllSettings()
    expect(after.storeNameEn).toBe('Lili Market')
    expect(after.taxRate).toBe(14)
    await call('settings.save', base())
  })
})

describe('IPC: printing requires authentication', () => {
  it('print.receipt rejects unauthenticated', async () => {
    asNone()
    const r = await call('print.receipt', '<html></html>')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/authenticated/i)
  })

  it('print.printers rejects unauthenticated', async () => {
    asNone()
    const r = await call('print.printers')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/authenticated/i)
  })

  it('print.printers passes auth for a cashier (empty list without window)', async () => {
    asCashier()
    const r = await call('print.printers')
    expect(r.ok).toBe(true)
    expect(r.data).toEqual([])
  })
})

describe('IPC: sensitive channels enforce auth server-side', () => {
  it('users.create denied for cashier via handler', async () => {
    asCashier()
    const r = await call('users.create', { username: 'evil2', password: 'x12345', displayName: 'E', role: 'admin' })
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/Permission/)
  })

  it('products.searchPos denied without session', async () => {
    asNone()
    const r = await call('products.searchPos', 'x')
    expect(r.ok).toBe(false)
  })

  it('sales.create denied without session', async () => {
    asNone()
    const r = await call('sales.create', { discount: 0, tax: 0, items: [], payment: { method: 'cash', amountPaid: 0 } })
    expect(r.ok).toBe(false)
  })

  it('db.path denied without session', async () => {
    asNone()
    const r = await call('db.path')
    expect(r.ok).toBe(false)
  })

  it('db.path works for authenticated admin', async () => {
    asAdmin()
    const r = await call('db.path')
    expect(r.ok).toBe(true)
    expect(typeof r.data).toBe('string')
  })

  it('backup.validate denied for cashier', async () => {
    asCashier()
    const r = await call('backup.validate', 'C:\\nope.db')
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/Permission/)
  })

  it('reports.financial denied for cashier', async () => {
    asCashier()
    const r = await call('reports.financial', {})
    expect(r.ok).toBe(false)
  })
})
