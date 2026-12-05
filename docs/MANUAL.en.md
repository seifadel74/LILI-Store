# LILI POS — User Manual (English)

## Getting started

### First launch

1. Open **LILI POS**.
2. The setup wizard appears. Enter your **store name**, your **name**, and a **password** (at least 8 characters).
3. Pick your language — **English** or **العربية**. You can change it later in **Settings**.
4. Click **Create account & start**.

> Write your password down somewhere safe. There is no "forgot password" — only another administrator can reset it.

### Logging in

Enter your username and password on the login screen. Cashiers see only the POS screen; administrators see the full menu.

## Daily work — Cashier

### Selling (POS screen)

1. The cursor is already in the **barcode field**. Scan a barcode with your USB scanner, or type a name/code and press **Search**.
2. The item is added to the cart. Scan again to add more, or use **+ / −** to change quantity.
3. Optionally enter a **discount** for the whole invoice.
4. Choose the **payment method** (Cash / Card / Other).
5. For cash, enter the **amount received** — the **change** is calculated automatically.
6. Click **Complete Sale**. The receipt prints (or use **Print receipt** / **Reprint**).

> To speed up: keep the scanner plugged in and focused on the barcode field. Scanning an unknown code shows a clear error — check the product exists and is active.

### Returns (if enabled by your administrator)

1. Open **Returns**, search the original invoice number.
2. Choose the items and quantities to return, enter a reason, and confirm.
3. The refund is recorded and stock is restored (if the item is sellable).

## Daily work — Administrator

### Adding products

**Products → Add product**: name (Arabic + English), barcode, SKU, category, unit, purchase cost, selling price, minimum stock level. Save, then receive initial stock from **Inventory** or a **Purchase**.

- **Import**: Products page → Import → choose a CSV file (columns: names, barcode, prices, unit…).
- **Export**: Products page → Export → CSV or Excel-compatible file.

### Buying stock

**Purchases → New purchase**: pick the supplier, add products with quantities and costs, apply a discount if needed, then **Confirm**. Confirming adds the stock and updates product costs automatically. You can save as **Draft** first.

### Stock adjustments

**Inventory → Adjust**: choose a product, enter the new quantity or change amount, pick a reason (damage, expiry, count correction…), and save. Every adjustment is recorded with who/when/why.

### Expenses

**Expenses → Add**: pick a category (rent, salaries, electricity…), amount, date, payment method.

### Suppliers

**Suppliers**: add/edit suppliers, record payments against their balance, view purchase history and statements.

### Reports

**Reports**: sales (today/week/month/custom range), top products, sales by cashier/payment method, inventory value, stock movements, and the full financial report (revenue → profit → expenses → net profit). Use **Export** for CSV.

### Users

**Users** (admin only): create cashier or admin accounts, reset passwords, and toggle the **allow returns** permission for cashiers.

### Settings

**Settings** (admin only): store name/address/phone (printed on receipts), language, currency, receipt printer & width, footer text, low-stock default, backup folder, automatic backup schedule.

### Backup & restore

**Backup**: create a manual backup anytime, choose the backup folder, and set an automatic daily backup. **Restore**: pick a backup file — the app validates it and keeps a safety copy of the current database first.

### Audit log

**Audit** (admin only): every login, sale, purchase, stock change, and settings change is recorded with the user and timestamp.

## Tips

- **Keyboard**: the POS is designed for speed — scan, scan, scan, then cash → complete.
- **Low stock**: products below their minimum level appear on the dashboard; adjust their minimum in the product form.
- **Weighted items** (kg, liter): quantities accept decimals.
- **Offline**: the app never needs the internet. Keep automatic backups on an external drive or another folder for safety.
