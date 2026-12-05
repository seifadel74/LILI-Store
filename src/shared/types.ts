// Shared domain types for LILI POS.
// Monetary values are stored as integer minor units (cents) in the DB,
// but APIs accept/return numbers in major units (e.g. 25.50 EGP).

export type Role = 'admin' | 'cashier'

export interface User {
  id: number
  username: string
  displayName: string
  role: Role
  active: boolean
  canReturn: boolean
  createdAt: string
}

export interface SessionUser {
  id: number
  username: string
  displayName: string
  role: Role
  permissions: string[]
}

export interface Category {
  id: number
  nameAr: string
  nameEn: string
}

export interface Product {
  id: number
  nameAr: string
  nameEn: string | null
  sku: string | null
  categoryId: number | null
  categoryNameAr?: string | null
  categoryNameEn?: string | null
  unit: string
  purchasePrice: number // major units
  sellingPrice: number
  stockQty: number
  minStock: number
  isDecimal: boolean
  expiryDate: string | null
  description: string | null
  active: boolean
  barcodes: string[]
  createdAt: string
  updatedAt: string
}

export interface Supplier {
  id: number
  name: string
  phone: string | null
  address: string | null
  contactPerson: string | null
  openingBalance: number // major units, positive = we owe them
  currentBalance: number
  notes: string | null
  active: boolean
  createdAt: string
}

export type StockMovementType =
  | 'purchase'
  | 'sale'
  | 'sale_return'
  | 'purchase_return'
  | 'adjustment'
  | 'damage'
  | 'expiry'
  | 'initial'

export interface StockMovement {
  id: number
  productId: number
  productNameAr?: string
  productNameEn?: string
  type: StockMovementType
  prevQty: number
  qtyChange: number
  newQty: number
  reason: string | null
  refType: string | null
  refId: number | null
  userId: number | null
  userName?: string | null
  createdAt: string
}

export interface PurchaseItemInput {
  productId: number
  qty: number
  unitCost: number
  discount?: number
}

export interface PurchaseInvoice {
  id: number
  invoiceNumber: string
  supplierId: number | null
  supplierName?: string | null
  status: 'draft' | 'confirmed'
  subtotal: number
  discount: number
  tax: number
  total: number
  paidAmount: number
  notes: string | null
  items: PurchaseItem[]
  createdBy: number | null
  createdAt: string
  confirmedAt: string | null
}

export interface PurchaseItem {
  id: number
  productId: number
  productNameAr?: string
  productNameEn?: string
  qty: number
  unitCost: number
  discount: number
  lineTotal: number
}

export interface PaymentInfo {
  method: string // 'cash' | 'card' | 'other:<name>'
  amountPaid: number
}

export interface SaleItemInput {
  productId: number
  qty: number
  unitPrice?: number // defaults to product selling price
  discount?: number
}

export interface SalesInvoice {
  id: number
  invoiceNumber: string
  status: 'completed' | 'voided' | 'returned'
  subtotal: number
  discount: number
  tax: number
  total: number
  paymentMethod: string
  amountPaid: number
  changeDue: number
  cashierId: number | null
  cashierName?: string | null
  items: SaleItem[]
  createdAt: string
}

export interface SaleItem {
  id: number
  productId: number
  productNameAr?: string
  productNameEn?: string
  qty: number
  unitPrice: number
  discount: number
  lineTotal: number
  returnedQty: number
}

export interface SalesReturn {
  id: number
  returnNumber: string
  salesInvoiceId: number
  salesInvoiceNumber?: string
  reason: string | null
  refundAmount: number
  refundMethod: string | null
  status: 'completed'
  items: SalesReturnItem[]
  createdBy: number | null
  createdAt: string
}

export interface SalesReturnItem {
  id: number
  salesInvoiceItemId: number
  productId: number
  productNameAr?: string
  productNameEn?: string
  qty: number
  unitPrice: number
  refundAmount: number
  restock: boolean
}

export interface Expense {
  id: number
  category: string
  description: string
  amount: number
  paymentMethod: string | null
  expenseDate: string
  notes: string | null
  createdBy: number | null
  createdAt: string
}

export interface SupplierPayment {
  id: number
  supplierId: number
  amount: number
  paymentMethod: string | null
  notes: string | null
  createdBy: number | null
  createdAt: string
}

export interface CashTransaction {
  id: number
  type: 'sale' | 'sale_return' | 'expense' | 'supplier_payment' | 'other'
  amount: number // positive = cash in, negative = cash out
  description: string | null
  refType: string | null
  refId: number | null
  createdBy: number | null
  createdAt: string
}

export interface DashboardData {
  todaySales: number
  todayInvoices: number
  todayProfit: number
  inventoryValue: number
  productCount: number
  lowStockCount: number
  outOfStockCount: number
  recentSales: SalesInvoice[]
  topProducts: { productId: number; nameAr: string; nameEn: string; qty: number; revenue: number }[]
  recentMovements: StockMovement[]
  salesChart: { date: string; total: number; profit: number }[]
}

export interface ReportRow {
  label: string
  value: number
  extra?: Record<string, string | number>
}

export interface SettingsData {
  storeNameAr: string
  storeNameEn: string
  storeAddress: string
  storePhone: string
  currency: string
  currencySymbol: string
  dateFormat: string
  timeFormat: string
  receiptFooter: string
  receiptWidth: number
  lowStockDefault: number
  allowNegativeStock: boolean
  allowCashierReturns: boolean
  taxRate: number // percent, 0 = disabled
  taxName: string
  backupPath: string
  backupFrequency: 'daily' | 'weekly' | 'monthly' | 'manual'
  backupRetention: number
  language: string
  paymentMethods: string[]
}

export interface AuditLog {
  id: number
  userId: number | null
  username: string | null
  action: string
  entityType: string | null
  entityId: number | null
  details: string | null
  createdAt: string
}

export interface BackupInfo {
  id: number
  filePath: string
  fileSize: number
  createdAt: string
  kind: 'manual' | 'auto' | 'pre-migration'
}

export interface PosProduct {
  id: number
  nameAr: string
  nameEn: string
  sellingPrice: number
  stockQty: number
  unit: string
  barcode?: string
}

export interface Paginated<T> {
  rows: T[]
  total: number
  page: number
  pageSize: number
}
