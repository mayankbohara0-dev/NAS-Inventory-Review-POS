# Next Action Inventory Review

A restaurant inventory review workspace for comparing sales, recipe usage, stock counts and supplier delivery/invoice quantities. It flags exceptions for a manager to review. It is a rules-based product, not a POS and not currently an AI-powered decision system.

## Run locally

```sh
npm install
npm run dev
```

`npm run build` creates `dist/` and refreshes `preview.html`.

Run `npm run test:input` to check CSV limits, field validation and safe spreadsheet exports.

Production builds require a valid `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; the Vite config rejects missing/placeholders and known secret/service-role keys. Development mode can still run the browser-only sample workspace without cloud configuration.

## Workspace data

In **Manage data**, add records manually or import CSVs. A manual stock count creates a location/item as part of that record; use the same date, location, item and unit in sales and delivery records to compare them. CSV import replaces all current records for that one source. Templates are available in the workspace.

CSV columns:

- Sales: `date,location,item,sold_qty,recipe_qty,unit`
- Stock: `date,location,item,opening_qty,closing_qty,unit`
- Deliveries: `date,location,item,received_qty,invoice_qty,unit`

## Supabase cloud setup

Apply every `supabase/migrations/*.sql` file in timestamp order in the product project's Supabase SQL Editor. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` from `.env.example`. Use only the publishable key in browser code. Never expose Supabase secret/service-role or JWT signing keys. Configure email confirmation, SMTP, redirect URLs, auth rate limits, MFA, CORS, backups, retention and region before customer use.

For local secret scanning, install Gitleaks and run `git config core.hooksPath .githooks`. GitHub Actions scans pushes, pull requests and full Git history.

Each account currently has one owner-scoped JSON workspace (2 MB maximum), with at most 5,000 rows per source and 512 KB per CSV. Sample workspaces save in browser local storage; signed-in workspaces sync to Supabase. Local sample data is fictional and does not copy into a new account. Configure HTTPS and security headers at the selected hosting provider before launch; this repository does not identify that provider.

## Current boundary

There is no POS/supplier integration, barcode scanning, purchase ordering, multi-user team support, item/location master-data screen, payment flow, OCR or AI model. Managers check every exception and make the decisions. Optional Umami and GlitchTip are consent-gated and disabled unless configured. Replace legal placeholders and verify privacy, retention and hosting details before launch.
