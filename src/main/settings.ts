import { getDb } from './db'
import type { SettingsData } from '../shared/types'
import { DEFAULT_SETTINGS } from './defaults'

const cache = new Map<string, string>()
let loaded = false

function ensureLoaded(): void {
  if (loaded) return
  const rows = getDb().prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  for (const r of rows) cache.set(r.key, r.value)
  loaded = true
}

export function getSetting(key: string, fallback?: string): string {
  ensureLoaded()
  return cache.get(key) ?? fallback ?? ''
}

export function getSettingInt(key: string, fallback: number): number {
  const v = parseInt(getSetting(key, String(fallback)), 10)
  return Number.isFinite(v) ? v : fallback
}

export function getSettingBool(key: string, fallback = false): boolean {
  const v = getSetting(key, fallback ? '1' : '0')
  return v === '1' || v === 'true'
}

export function setSetting(key: string, value: string): void {
  ensureLoaded()
  cache.set(key, value)
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
    .run(key, value)
}

export function getAllSettings(): SettingsData {
  ensureLoaded()
  const g = (k: string) => cache.get(k) ?? (DEFAULT_SETTINGS as Record<string, string>)[k] ?? ''
  let methods: string[] = ['cash', 'card']
  try {
    const parsed = JSON.parse(g('payment_methods') || '[]')
    if (Array.isArray(parsed)) methods = parsed
  } catch { /* keep default */ }
  return {
    storeNameAr: g('store_name_ar'),
    storeNameEn: g('store_name_en'),
    storeAddress: g('store_address'),
    storePhone: g('store_phone'),
    currency: g('currency') || 'EGP',
    currencySymbol: g('currency_symbol') || 'EGP',
    dateFormat: g('date_format') || 'YYYY-MM-DD',
    timeFormat: (g('time_format') === '12h' ? '12h' : '24h') as '12h' | '24h',
    receiptFooter: g('receipt_footer'),
    receiptWidth: parseInt(g('receipt_width') || '80', 10) === 58 ? 58 : 80,
    lowStockDefault: parseFloat(g('low_stock_default') || '10'),
    allowNegativeStock: g('allow_negative_stock') === '1',
    allowCashierReturns: g('allow_cashier_returns') === '1',
    taxRate: parseFloat(g('tax_rate') || '0'),
    taxName: g('tax_name') || 'Tax',
    backupPath: g('backup_path'),
    backupFrequency: (g('backup_frequency') || 'daily') as SettingsData['backupFrequency'],
    backupRetention: parseInt(g('backup_retention') || '30', 10),
    language: g('language') === 'en' ? 'en' : 'ar',
    paymentMethods: methods
  }
}

export function saveSettings(s: SettingsData): void {
  const entries: [string, string][] = [
    ['store_name_ar', s.storeNameAr],
    ['store_name_en', s.storeNameEn],
    ['store_address', s.storeAddress],
    ['store_phone', s.storePhone],
    ['currency', s.currency],
    ['currency_symbol', s.currencySymbol],
    ['date_format', s.dateFormat],
    ['time_format', s.timeFormat],
    ['receipt_footer', s.receiptFooter],
    ['receipt_width', String(s.receiptWidth)],
    ['low_stock_default', String(s.lowStockDefault)],
    ['allow_negative_stock', s.allowNegativeStock ? '1' : '0'],
    ['allow_cashier_returns', s.allowCashierReturns ? '1' : '0'],
    ['tax_rate', String(s.taxRate)],
    ['tax_name', s.taxName],
    ['backup_path', s.backupPath],
    ['backup_frequency', s.backupFrequency],
    ['backup_retention', String(s.backupRetention)],
    ['language', s.language],
    ['payment_methods', JSON.stringify(s.paymentMethods)]
  ]
  for (const [k, v] of entries) setSetting(k, v)
}

export function invalidateSettingsCache(): void {
  loaded = false
  cache.clear()
}
