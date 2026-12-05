import Database from 'better-sqlite3'
import fs from 'fs'
import path from 'path'
import schemaSql from './schema.sql?raw'

let db: Database.Database | null = null
let dbPath = ''

export function getDbPath(): string {
  return dbPath
}

export function openDatabase(filePath: string): Database.Database {
  dbPath = filePath
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  db = new Database(filePath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  db.pragma('synchronous = NORMAL')
  migrate(db)
  return db
}

export function getDb(): Database.Database {
  if (!db) throw new Error('Database not initialized')
  return db
}

export function closeDatabase(): void {
  if (db) {
    db.close()
    db = null
  }
}

function migrate(database: Database.Database): void {
  database.exec(`CREATE TABLE IF NOT EXISTS migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`)
  const current = database.prepare('SELECT MAX(version) AS v FROM migrations').get() as { v: number | null }
  const version = current.v ?? 0
  if (version < 1) {
    const tx = database.transaction(() => {
      database.exec(schemaSql)
      seedDefaults(database)
      database.prepare('INSERT INTO migrations (version) VALUES (1)').run()
    })
    tx()
  }
  // Future migrations: if (version < 2) { ... }
}

export function integrityCheck(): { ok: boolean; result: string } {
  const d = getDb()
  const r = d.pragma('integrity_check') as { integrity_check: string }[]
  const res = r.map((x) => x.integrity_check).join('; ')
  return { ok: res === 'ok', result: res }
}

function seedDefaults(d: Database.Database): void {
  const units: [string, string, string][] = [
    ['piece', 'قطعة', 'Piece'],
    ['box', 'علبة', 'Box'],
    ['kg', 'كيلوجرام', 'Kilogram'],
    ['g', 'جرام', 'Gram'],
    ['l', 'لتر', 'Liter'],
    ['pack', 'باكيت', 'Pack'],
    ['bottle', 'زجاجة', 'Bottle'],
    ['other', 'أخرى', 'Other']
  ]
  const insUnit = d.prepare('INSERT OR IGNORE INTO units (code, name_ar, name_en) VALUES (?,?,?)')
  for (const u of units) insUnit.run(...u)

  const defaults: [string, string][] = [
    ['store_name_ar', ''],
    ['store_name_en', ''],
    ['store_address', ''],
    ['store_phone', ''],
    ['currency', 'EGP'],
    ['currency_symbol', 'EGP'],
    ['date_format', 'YYYY-MM-DD'],
    ['time_format', '24h'],
    ['receipt_footer', 'Thank you! / شكراً لتسوقكم'],
    ['receipt_width', '80'],
    ['low_stock_default', '10'],
    ['allow_negative_stock', '0'],
    ['allow_cashier_returns', '0'],
    ['tax_rate', '0'],
    ['tax_name', 'Tax'],
    ['backup_path', ''],
    ['backup_frequency', 'daily'],
    ['backup_retention', '30'],
    ['language', 'ar'],
    ['payment_methods', JSON.stringify(['cash', 'card'])],
    ['store_logo', ''],
    ['next_purchase_number', '1'],
    ['next_sale_number', '1'],
    ['next_return_number', '1']
  ]
  const ins = d.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?,?)')
  for (const [k, v] of defaults) ins.run(k, v)
}
