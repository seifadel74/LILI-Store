import { z } from 'zod'

const money = z.number().finite().min(0).max(999999999)
const qty = z.number().finite().min(0).max(999999999)
const id = z.number().int().positive()
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}/)

export const loginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(256)
})

export const setupSchema = z.object({
  username: z.string().min(3).max(64).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(6).max(256),
  displayName: z.string().min(1).max(128)
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(6).max(256)
})

export const productSchema = z.object({
  nameAr: z.string().min(1).max(256),
  nameEn: z.string().max(256).optional().nullable(),
  sku: z.string().max(64).optional().nullable(),
  categoryId: id.optional().nullable(),
  unit: z.string().min(1).max(32),
  purchasePrice: money,
  sellingPrice: money,
  minStock: qty.default(0),
  isDecimal: z.boolean().default(false),
  expiryDate: z.string().optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  barcodes: z.array(z.string().min(1).max(64)).max(20).default([])
})

export const productPatchSchema = productSchema.partial().extend({ id })

export const barcodeSchema = z.object({
  productId: id,
  barcode: z.string().min(1).max(64)
})

export const categorySchema = z.object({
  nameAr: z.string().min(1).max(128),
  nameEn: z.string().max(128).optional().nullable()
})

export const supplierSchema = z.object({
  name: z.string().min(1).max(256),
  phone: z.string().max(64).optional().nullable(),
  address: z.string().max(512).optional().nullable(),
  contactPerson: z.string().max(128).optional().nullable(),
  openingBalance: money.default(0),
  notes: z.string().max(2000).optional().nullable()
})

export const supplierPatchSchema = supplierSchema.partial().extend({ id })

export const purchaseItemSchema = z.object({
  productId: id,
  qty: qty.refine((v) => v > 0, 'qty must be > 0'),
  unitCost: money,
  discount: money.default(0)
})

export const purchaseInvoiceSchema = z.object({
  supplierId: id.optional().nullable(),
  discount: money.default(0),
  tax: money.default(0),
  paidAmount: money.default(0),
  notes: z.string().max(2000).optional().nullable(),
  items: z.array(purchaseItemSchema).min(1)
})

export const saleItemSchema = z.object({
  productId: id,
  qty: qty.refine((v) => v > 0, 'qty must be > 0'),
  unitPrice: money.optional(),
  discount: money.default(0)
})

export const saleSchema = z.object({
  discount: money.default(0),
  tax: money.default(0),
  payment: z.object({
    method: z.string().min(1).max(64),
    amountPaid: money
  }),
  items: z.array(saleItemSchema).min(1)
})

export const returnItemSchema = z.object({
  salesInvoiceItemId: id,
  qty: qty.refine((v) => v > 0),
  restock: z.boolean().default(true)
})

export const salesReturnSchema = z.object({
  salesInvoiceId: id,
  reason: z.string().max(512).optional().nullable(),
  refundMethod: z.string().max(64).optional().nullable(),
  items: z.array(returnItemSchema).min(1)
})

export const expenseSchema = z.object({
  category: z.string().min(1).max(64),
  description: z.string().min(1).max(512),
  amount: money.refine((v) => v > 0),
  paymentMethod: z.string().max(64).optional().nullable(),
  expenseDate: dateStr,
  notes: z.string().max(2000).optional().nullable()
})

export const supplierPaymentSchema = z.object({
  supplierId: id,
  amount: money.refine((v) => v > 0),
  paymentMethod: z.string().max(64).optional().nullable(),
  notes: z.string().max(512).optional().nullable()
})

export const stockAdjustmentSchema = z.object({
  productId: id,
  newQty: qty,
  reason: z.string().min(1).max(512),
  type: z.enum(['adjustment', 'damage', 'expiry']).default('adjustment')
})

export const stockReceiveSchema = z.object({
  productId: id,
  qty: qty.refine((v) => v > 0),
  unitCost: money.optional(),
  reason: z.string().max(512).optional().nullable()
})

export const settingsSchema = z.object({
  storeNameAr: z.string().max(256),
  storeNameEn: z.string().max(256),
  storeAddress: z.string().max(512),
  storePhone: z.string().max(64),
  currency: z.string().max(8),
  currencySymbol: z.string().max(8),
  dateFormat: z.string().max(32),
  timeFormat: z.enum(['12h', '24h']),
  receiptFooter: z.string().max(1024),
  receiptWidth: z.union([z.literal(58), z.literal(80)]),
  lowStockDefault: qty,
  allowNegativeStock: z.boolean(),
  allowCashierReturns: z.boolean(),
  taxRate: z.number().min(0).max(100),
  taxName: z.string().max(64),
  backupPath: z.string().max(1024),
  backupFrequency: z.enum(['daily', 'weekly', 'monthly', 'manual']),
  backupRetention: z.number().int().min(1).max(365),
  language: z.enum(['en', 'ar']),
  paymentMethods: z.array(z.string().min(1).max(64)).max(20)
})

export const userSchema = z.object({
  username: z.string().min(3).max(64).regex(/^[a-zA-Z0-9_.-]+$/),
  password: z.string().min(6).max(256).optional(),
  displayName: z.string().min(1).max(128),
  role: z.enum(['admin', 'cashier']),
  active: z.boolean().default(true),
  canReturn: z.boolean().default(false)
})

export const userPatchSchema = userSchema.partial().extend({ id })

export const reportFilterSchema = z.object({
  from: dateStr.optional().nullable(),
  to: dateStr.optional().nullable()
})

export type ProductInput = z.infer<typeof productSchema>
export type PurchaseInvoiceInput = z.infer<typeof purchaseInvoiceSchema>
export type SaleInput = z.infer<typeof saleSchema>
export type SalesReturnInput = z.infer<typeof salesReturnSchema>
export type SettingsInput = z.infer<typeof settingsSchema>
export type ExpenseInput = z.infer<typeof expenseSchema>
