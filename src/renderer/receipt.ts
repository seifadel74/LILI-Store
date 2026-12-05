import type { SalesInvoice, SalesReturn, SettingsData } from '@shared/types'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function saleReceiptHtml(inv: SalesInvoice, settings: SettingsData | null, lang: string): string {
  const ar = lang === 'ar'
  const storeName = ar ? settings?.storeNameAr || settings?.storeNameEn : settings?.storeNameEn || settings?.storeNameAr
  const width = settings?.receiptWidth === 58 ? 58 : 80
  const cur = settings?.currencySymbol || settings?.currency || ''
  const money = (v: number) => `${v.toFixed(2)} ${cur}`.trim()
  const date = new Date(inv.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-GB')
  const dir = ar ? 'rtl' : 'ltr'
  const L = {
    invoice: ar ? 'فاتورة' : 'INVOICE',
    date: ar ? 'التاريخ' : 'Date',
    cashier: ar ? 'الكاشير' : 'Cashier',
    item: ar ? 'الصنف' : 'Item',
    qty: ar ? 'كمية' : 'Qty',
    price: ar ? 'السعر' : 'Price',
    total: ar ? 'الإجمالي' : 'Total',
    subtotal: ar ? 'المجموع الفرعي' : 'Subtotal',
    discount: ar ? 'الخصم' : 'Discount',
    tax: ar ? settings?.taxName || 'Tax' : settings?.taxName || 'Tax',
    paid: ar ? 'المدفوع' : 'Paid',
    change: ar ? 'الباقي' : 'Change',
    voided: ar ? '*** ملغاة ***' : '*** VOIDED ***',
    footer: settings?.receiptFooter || (ar ? 'شكراً لتسوقكم' : 'Thank you!')
  }
  const rows = inv.items
    .map(
      (i) => `<tr>
        <td style="text-align:start">${esc(i.productNameAr || '')}${i.productNameEn ? `<br><small>${esc(i.productNameEn)}</small>` : ''}</td>
        <td style="text-align:center">${i.qty}</td>
        <td style="text-align:center">${money(i.unitPrice)}</td>
        <td style="text-align:end">${money(i.lineTotal)}</td>
      </tr>`
    )
    .join('')
  return `<!DOCTYPE html><html dir="${dir}"><head><meta charset="utf-8"><style>
    body { font-family: 'Courier New', monospace; width: ${width}mm; margin: 0 auto; padding: 8px; font-size: 12px; direction: ${dir}; }
    .center { text-align: center; } .bold { font-weight: bold; } .line { border-top: 1px dashed #000; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; } td, th { padding: 2px 0; vertical-align: top; }
    small { color: #444; }
  </style></head><body>
    <div class="center bold" style="font-size:14px">${esc(storeName || 'LILI POS')}</div>
    ${settings?.storeAddress ? `<div class="center">${esc(settings.storeAddress)}</div>` : ''}
    ${settings?.storePhone ? `<div class="center">${esc(settings.storePhone)}</div>` : ''}
    <div class="line"></div>
    ${inv.status === 'voided' ? `<div class="center bold">${L.voided}</div>` : ''}
    <div class="center bold">${L.invoice}: ${esc(inv.invoiceNumber)}</div>
    <div class="center">${L.date}: ${date}</div>
    <div class="center">${L.cashier}: ${esc(inv.cashierName || '')}</div>
    <div class="center">${L.invoice === '' ? '' : ''}${ar ? 'الدفع' : 'Payment'}: ${esc(inv.paymentMethod)}</div>
    <div class="line"></div>
    <table>
      <tr class="bold"><td>${L.item}</td><td style="text-align:center">${L.qty}</td><td style="text-align:center">${L.price}</td><td style="text-align:end">${L.total}</td></tr>
      ${rows}
    </table>
    <div class="line"></div>
    <table>
      <tr><td>${L.subtotal}</td><td style="text-align:end">${money(inv.subtotal)}</td></tr>
      ${inv.discount > 0 ? `<tr><td>${L.discount}</td><td style="text-align:end">-${money(inv.discount)}</td></tr>` : ''}
      ${inv.tax > 0 ? `<tr><td>${L.tax}</td><td style="text-align:end">${money(inv.tax)}</td></tr>` : ''}
      <tr class="bold"><td>${L.total}</td><td style="text-align:end">${money(inv.total)}</td></tr>
      <tr><td>${L.paid}</td><td style="text-align:end">${money(inv.amountPaid)}</td></tr>
      ${inv.changeDue > 0 ? `<tr><td>${L.change}</td><td style="text-align:end">${money(inv.changeDue)}</td></tr>` : ''}
    </table>
    <div class="line"></div>
    <div class="center">${esc(L.footer)}</div>
  </body></html>`
}

export function returnReceiptHtml(ret: SalesReturn, settings: SettingsData | null, lang: string): string {
  const ar = lang === 'ar'
  const storeName = ar ? settings?.storeNameAr || settings?.storeNameEn : settings?.storeNameEn || settings?.storeNameAr
  const width = settings?.receiptWidth === 58 ? 58 : 80
  const cur = settings?.currencySymbol || settings?.currency || ''
  const money = (v: number) => `${v.toFixed(2)} ${cur}`.trim()
  const date = new Date(ret.createdAt).toLocaleString(ar ? 'ar-EG' : 'en-GB')
  const dir = ar ? 'rtl' : 'ltr'
  const rows = ret.items
    .map(
      (i) => `<tr>
        <td style="text-align:start">${esc(i.productNameAr || '')}</td>
        <td style="text-align:center">${i.qty}</td>
        <td style="text-align:end">${money(i.refundAmount)}</td>
      </tr>`
    )
    .join('')
  return `<!DOCTYPE html><html dir="${dir}"><head><meta charset="utf-8"><style>
    body { font-family: 'Courier New', monospace; width: ${width}mm; margin: 0 auto; padding: 8px; font-size: 12px; direction: ${dir}; }
    .center { text-align: center; } .bold { font-weight: bold; } .line { border-top: 1px dashed #000; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; } td, th { padding: 2px 0; }
  </style></head><body>
    <div class="center bold" style="font-size:14px">${esc(storeName || 'LILI POS')}</div>
    <div class="center bold">${ar ? 'إيصال مرتجع' : 'RETURN RECEIPT'}</div>
    <div class="line"></div>
    <div class="center">${ar ? 'رقم الإرجاع' : 'Return #'}: ${esc(ret.returnNumber)}</div>
    <div class="center">${ar ? 'الفاتورة الأصلية' : 'Original Invoice'}: ${esc(ret.salesInvoiceNumber || '')}</div>
    <div class="center">${ar ? 'التاريخ' : 'Date'}: ${date}</div>
    ${ret.reason ? `<div class="center">${ar ? 'السبب' : 'Reason'}: ${esc(ret.reason)}</div>` : ''}
    <div class="line"></div>
    <table>
      <tr class="bold"><td>${ar ? 'الصنف' : 'Item'}</td><td style="text-align:center">${ar ? 'كمية' : 'Qty'}</td><td style="text-align:end">${ar ? 'المبلغ' : 'Amount'}</td></tr>
      ${rows}
      <tr class="bold"><td colspan="2">${ar ? 'إجمالي الاسترداد' : 'Total Refund'}</td><td style="text-align:end">${money(ret.refundAmount)}</td></tr>
    </table>
    <div class="line"></div>
    <div class="center">${esc(settings?.receiptFooter || '')}</div>
  </body></html>`
}
