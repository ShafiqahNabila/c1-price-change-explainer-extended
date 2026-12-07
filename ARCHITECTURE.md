# Architecture and data flow

![Architecture](docs/architecture.png)

(Source: `docs/architecture.svg`, drawn by `docs/diagram/draw.py`; run `python docs/diagram/draw.py` to redraw the SVG.)

## What comes from the legacy system and what is new
| Legacy file (read only) | Imported into | Used for |
| --- | --- | --- |
| `exports/SAP_EXPORT_COSTED_BOM.csv` | `costed_bom` | SAP's current cost per product and item, costing date |
| `exports/SAP_EXPORT_PRICE_CONDITIONS.csv` | `sap_conditions` | which supplier supplies which item (the supplier's item list), SAP's prices for the re-costing check |
| `exports/SE16_LFA1.txt` | `vendors` | supplier accounts are linked to these vendor ids |
| `exports/SE16_MARA.txt` | `materials` | item descriptions, unknown-item check |
| `exports/SE16_TCURR.txt` | `fx_rates` | MYR exchange rates (reversed SAP dates converted) |
| `company_files/price_lists/*.xlsx` | `legacy_prices` | 4-decimal prices up to SAP's costing date (needed to reproduce SAP exactly); unknown suppliers flagged |
| `company_files/Old Product Bom/*.xlsx` | `old_bom`, `old_bom_totals` | last year's cost for the comparison |
| (`exports/SAP_EXPORT_BOM.csv` is not needed: the costed BOM carries the same lines) | | |

**New:** the Nuxt app, its SQLite database (`users`, `sessions`, `submissions`, `audit_log`, `ai_calls`, `notifications`,
`import_runs`, `import_issues`), and the SAP export file. The legacy database is never contacted; the legacy folders are
mounted read only.

## How SAP stays in step (we cannot write to it)
1. The item manager approves a price in the portal.
2. **Approved prices → Download** gives `approved_prices_for_SAP_<date>.csv`, in SAP condition layout: vendor and material with leading zeros,
   comma decimals, `Per`, valid from and to, plus the reason and the submission number. Each row is marked as exported.
3. The item manager enters the rows in SAP (ME12 / MEK1).
4. In the legacy system: EXPORT → *Re-create SAP downloads*.
5. In the portal: *Run the import again*. SAP's prices now include the approved ones, and the costing check shows whether SAP and the portal agree.

## The path of one submission
| Step | What happens | File |
| --- | --- | --- |
| 1 | Supplier signs in: bcrypt check, lock after 5 failures, session token (only its SHA-256 stored), httpOnly sameSite=strict cookie, CSRF token | `server/api/auth/login.post.ts`, `server/lib/auth.ts` |
| 2 | Supplier page lists only its items (from SAP conditions, by the session's vendor id) and current prices | `server/api/supplier-items.get.ts`, `workflow.itemsForVendor/currentPrice` |
| 3 | Form checked in the page, then on the server with zod: price (decimal string), currency, per 1/100/1000, date, reason of 10 to 500 characters | `app/pages/supplier/index.vue`, `workflow.submissionSchema` |
| 4 | Server checks the supplier really supplies the item, refuses a second pending submission for the same item and date (unique index plus idempotency key), computes the change against the current price, flags >30%, a currency change, a past date or no known price, stores exact decimals, writes the audit record and notifies the item managers | `server/api/submissions.post.ts`, `workflow.submit` |
| 5 | Item manager's queue shows the previous and new price, the change % and the reason; approve, or reject with a note (transaction, audit, notify the supplier); approval also records a `price.change` audit entry with the old and new price | `app/pages/manager/index.vue`, `submissions/[id]/decision.post.ts`, `workflow.decide` |
| 6 | The price takes effect on its effective date: re-costing on a date uses approved submissions with effective date ≤ that date, overlaying SAP and price-list prices | `costing.supplierPrices` |
| 7 | Procurement chooses a product and a date: old BOM vs SAP now vs re-costed, per-item effect and share; the check that re-costing without submissions equals SAP is shown | `products/[id].get.ts`, `costing.compareProduct`, `verifyAgainstSap` |
| 8 | **Explain with AI**: minimal payload (changed items, their submissions with id, supplier, date, applied or not, reason as `supplier_text`), versioned prompt, OpenAI call from the server with timeout, retry, user limit and cost cap; answer checked; fallback without AI; logged | `products/[id]/explain.post.ts`, `server/lib/ai.ts`, `server/prompts/explain.ts` |
| 9 | Item manager downloads the SAP export file | `export/sap.get.ts`, `workflow.exportForSap` |

## Endpoints and who may call them
| Endpoint | Roles |
| --- | --- |
| `GET /api/health` | anyone (no data) |
| `POST /api/auth/login` | anyone (rate limited: 30 per minute per address) |
| `GET /api/auth/me`, `POST /api/auth/logout`, `GET /api/notifications` | signed in |
| `POST /api/setup/admin` | only while there are no accounts, only from the server itself |
| `GET /api/supplier-items`, `POST /api/submissions`, `POST /api/submissions/:id/withdraw` | supplier (own vendor only) |
| `GET /api/submissions` | supplier (own only), item manager, procurement, admin |
| `POST /api/submissions/:id/decision`, `GET /api/export/sap` | item manager |
| `GET /api/products`, `GET /api/products/:id`, `POST /api/products/:id/explain` | procurement, item manager, admin |
| `GET/POST /api/admin/users`, `PATCH /api/admin/users/:id`, `GET /api/admin/vendors`, `GET /api/admin/audit`, `POST /api/admin/import` | admin |
| `GET /api/admin/import` | admin, item manager |

Every change (`POST`, `PATCH`) also needs the session's CSRF token in `x-csrf-token`.

## Protection points
- **Key:** `NUXT_LLM_API_KEY` exists only in the server's environment (or the installed system's settings file), read in
  `server/lib/config.ts`, used only in `server/lib/ai.ts`. It is not under `runtimeConfig.public`, never returned by any route,
  and never logged (`server/lib/log.ts` scrubs secret fields).
- **Supplier text:** passed to the model only as the JSON field `supplier_text`, which the prompt declares untrusted. Reasons that look like
  instructions are classed `suspect` in code and never treated as reasons. `validate()` drops unknown evidence ids, ids from another item,
  non-reasons, unknown themes, numbers not in the input and words not found in the cited reasons, and replaces the line with the rule text.
- **Access:** `requireUser(event, roles)` in every route (`server/utils/guard.ts`). The supplier's vendor id comes from the session, never
  from the request. The page hides links too, but the server is what enforces access.
- **Input and output:** zod on every body and query; 64 KB body limit; Vue escapes all output (no `v-html`); the CSV export
  neutralises formula characters.
- **Headers and limits:** CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, HSTS when `NUXT_COOKIE_SECURE=true`; API rate limit.
- **Settings:** environment variables first (`server/lib/config.ts`); one loader for Docker, development and the installed system.

## Two layouts
| | Server (production) | Installed on one Windows computer |
| --- | --- | --- |
| Start | `docker compose up -d` (Node.js 22 image, `node .output/server/index.mjs`) | Start-menu shortcut runs the bundled Node.js with `.output/server/index.mjs` on 127.0.0.1 |
| Data | Docker volume `/data/app.sqlite`, backups in `/data/backups` | `%APPDATA%\PriceChangeExplainerExtended\` |
| Legacy files | host folder mounted read only at `/legacy` | folders chosen on the first-run page, or the bundled `sample_data` |
| Settings | `.env` → environment | environment first, then `settings.json` written by the first-run page |
| HTTPS | reverse proxy (documented, simulated) | local only (127.0.0.1) |
