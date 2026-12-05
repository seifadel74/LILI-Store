export interface ApiResult<T> {
  ok: boolean
  data?: T
  error?: string
}

async function call<T = any>(channel: string, ...args: unknown[]): Promise<T> {
  const lili = (window as unknown as { lili: { invoke: (c: string, ...a: unknown[]) => Promise<ApiResult<T>> } }).lili
  const res = await lili.invoke(channel, ...args)
  if (!res.ok) throw new Error(res.error || 'Unknown error')
  return res.data as T
}

// Typed API surface
export const api = {
  auth: {
    status: () => call<{ hasUsers: boolean; user: unknown }>('auth.status'),
    setup: (input: { username: string; password: string; displayName: string }) => call('auth.setup', input),
    login: (input: { username: string; password: string }) => call('auth.login', input),
    logout: () => call('auth.logout'),
    me: () => call('auth.me'),
    changePassword: (input: { currentPassword: string; newPassword: string }) => call('auth.changePassword', input)
  },
  dashboard: { get: () => call('dashboard.get') },
  reports: {
    sales: (f: object) => call('reports.sales', f),
    financial: (f: object) => call('reports.financial', f),
    salesByProduct: (f: object) => call('reports.salesByProduct', f),
    salesByCategory: (f: object) => call('reports.salesByCategory', f),
    cash: (f: object) => call('reports.cash', f),
    purchases: (f: object) => call('reports.purchases', f),
    expenses: (f: object) => call('reports.expenses', f)
  },
  products: {
    list: (opts?: object) => call('products.list', opts),
    get: (id: number) => call('products.get', id),
    searchPos: (q: string) => call<import('@shared/types').PosProduct[]>('products.searchPos', q),
    byBarcode: (bc: string) => call<import('@shared/types').Product | null>('products.byBarcode', bc),
    create: (input: object) => call('products.create', input),
    update: (id: number, patch: object) => call('products.update', id, patch),
    setActive: (id: number, active: boolean) => call('products.setActive', id, active),
    remove: (id: number) => call('products.delete', id),
    categories: () => call('products.categories'),
    saveCategory: (input: object) => call('products.saveCategory', input),
    deleteCategory: (id: number) => call('products.deleteCategory', id),
    units: () => call('products.units'),
    importCsv: () => call<{ imported: number; errors: string[]; canceled?: boolean }>('products.importCsv'),
    exportCsvFile: () => call<{ canceled: boolean; path?: string }>('products.exportCsvFile')
  },
  inventory: {
    movements: (opts?: object) => call('inventory.movements', opts),
    alerts: () => call('inventory.alerts'),
    valuation: () => call('inventory.valuation'),
    adjust: (input: object) => call('inventory.adjust', input),
    receive: (input: object) => call('inventory.receive', input)
  },
  purchases: {
    list: (opts?: object) => call('purchases.list', opts),
    get: (id: number) => call('purchases.get', id),
    create: (input: object) => call('purchases.create', input),
    createDraft: (input: object) => call('purchases.createDraft', input),
    confirm: (id: number) => call('purchases.confirm', id),
    remove: (id: number) => call('purchases.delete', id)
  },
  sales: {
    create: (input: object) => call('sales.create', input),
    list: (opts?: object) => call('sales.list', opts),
    get: (id: number) => call('sales.get', id),
    byNumber: (n: string) => call('sales.byNumber', n),
    recent: (limit?: number) => call('sales.recent', limit),
    void: (id: number, reason: string) => call('sales.void', id, reason)
  },
  returns: {
    create: (input: object) => call('returns.create', input),
    list: (opts?: object) => call('returns.list', opts),
    get: (id: number) => call('returns.get', id),
    forInvoice: (id: number) => call('returns.forInvoice', id)
  },
  suppliers: {
    list: (opts?: object) => call('suppliers.list', opts),
    get: (id: number) => call('suppliers.get', id),
    save: (input: object) => call('suppliers.save', input),
    remove: (id: number) => call('suppliers.delete', id),
    pay: (input: object) => call('suppliers.pay', input),
    payments: (id: number) => call('suppliers.payments', id),
    statement: (id: number) => call('suppliers.statement', id)
  },
  expenses: {
    list: (opts?: object) => call('expenses.list', opts),
    create: (input: object) => call('expenses.create', input),
    remove: (id: number) => call('expenses.delete', id)
  },
  users: {
    list: () => call('users.list'),
    create: (input: object) => call('users.create', input),
    update: (id: number, patch: object) => call('users.update', id, patch),
    remove: (id: number) => call('users.delete', id)
  },
  settings: {
    get: () => call('settings.get'),
    save: (input: object) => call('settings.save', input)
  },
  audit: { list: (opts?: object) => call('audit.list', opts) },
  backup: {
    create: (kind?: string) => call('backup.create', kind),
    list: () => call('backup.list'),
    validate: (p: string) => call('backup.validate', p),
    restore: (p: string) => call<{ ok: boolean; error?: string; restartRequired?: boolean }>('backup.restore', p),
    pickFile: () => call<string | null>('backup.pickFile')
  },
  print: {
    receipt: (html: string) => call('print.receipt', html),
    printers: () => call<{ name: string; isDefault: boolean }[]>('print.printers')
  },
  db: {
    integrity: () => call('db.integrity'),
    path: () => call('db.path')
  },
  app: { version: () => call('app.version') }
}
