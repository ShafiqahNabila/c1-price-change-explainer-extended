# Capstone 1 - Price Change Explainer (Scenario 2)

## About this project
This is **Scenario 2** of my Capstone 1 project for **Randicor Epic Sdn Bhd**: a web-based **supplier price portal** that replaces suppliers emailing price lists and the item manager copying them into Excel.

- **Suppliers** sign in and submit a new price for their own items only (price, currency, price per unit, effective date) with a **required reason**. Vague reasons such as "price up" are refused.
- **The item manager** reviews an approval queue that shows the old and new price, the % change and the reason. Changes above 30%, currency changes and past dates are **flagged**. The item manager approves, or rejects with a note.
- **Approved prices are exported as a CSV in SAP condition layout** (for ME12 / MEK1). The portal **never writes to SAP or its database**; it only reads the SAP export files and the company Excel files.
- **Procurement** picks a product and a date and sees it **re-costed with SAP's own rule** (average of valid supplier prices ÷ per × exchange rate). Before any submission, this matches SAP's costed BOM for all 12 products. Each item that moved shows its effect, its share of the change and the supplier's reason.
- **Explain with AI** (OpenAI, `gpt-6-luna`) writes the explanation. Every reason, number and source is checked against the submissions before it is shown, and a rule-based answer is used if the AI fails. Suspicious text in a reason, such as an attempt to give the AI instructions, is ignored.
- **Built for production (PR-1 to PR-17):** role-based accounts with lock-out, an append-only audit trail, backup and restore, structured logs, a health check, Docker and a Windows installer, plus CI with unit, end-to-end and load tests.

**Results:** re-costing matches SAP for 12/12 products. The AI evaluation got 7/7 correct with gpt-6-luna at about USD 0.0003 and 3.4 s per question ([submission/evaluation.md](submission/evaluation.md)). The load test ran 20 users for 30 s with p95 66 ms and 0 errors.

- Author: Shafiqah Nabila
- Built with Nuxt 4 (Vue) on **Node.js 22 LTS**, SQLite, OpenAI. Licence: MIT ([LICENSE](LICENSE)).
- CI: [![ci](https://github.com/ShafiqahNabila/c1-price-change-explainer-extended/actions/workflows/ci.yml/badge.svg)](https://github.com/ShafiqahNabila/c1-price-change-explainer-extended/actions/workflows/ci.yml)

## Which scenario fits you?
This is **Scenario 2**: a new supplier price submission system that the company has to roll out and adopt.
If your company is **not ready to roll out and adopt a new system** and needs a workaround on its existing files,
go to [Price change explainer](https://github.com/ShafiqahNabila/c1-price-change-explainer) (Scenario 1).

## Problem
**Procurement** must answer distributors who ask why a product's price went up. Today the reasons sit in the supplier emails, and in
the remarks the **item manager** copies into one Excel price list per item, often blank or vague. To answer, procurement compares
SAP's new BOM with last year's BOM by hand and digs through the Excel files, which takes over an hour per product.
**Suppliers** email price lists with no fixed format.

**Fast** means two things:
- a supplier states the reason once, in a form that will not accept a price without one;
- procurement gets the re-costed product, the items that moved and each supplier's own reason in one page, in under a minute.

## What it does
**Built and working:**
| Page | Who | What |
| --- | --- | --- |
| Sign in | everyone | email and password; 5 wrong attempts lock the account for 15 minutes |
| Submit a price | supplier | only the items SAP links to this supplier; price, currency, price per 1/100/1000, effective date, **required reason**; checked in the page and on the server; shows the change % live |
| My submissions | supplier | full history with status (pending, approved, rejected with the item manager's note, withdrawn); nothing is overwritten |
| Approval queue | item manager | previous price → new price, change %, the reason; **flagged** if over 30%, a currency change, a past date or no known price; approve, or reject with a note |
| Approved prices and SAP export | item manager | approved prices with "in effect from"; download a CSV in SAP condition layout to type into SAP |
| Procurement | procurement (also the item manager and admin) | choose a product and a date: last year's BOM, SAP's costed BOM now and the product **re-costed with approved prices** (optionally pending ones), items up or down and each one's effect and share; **Explain with AI**, with every reason traced to its submission (supplier and date) |
| Administration | admin | create, disable and enable accounts; re-run the legacy import; the costing check (12/12); flagged records; the audit trail |
| First-time setup | first run | creates the first administrator (there is no default account or password) |

**Behind the pages:**
- **Read-only import** of the SAP exports and company Excel files (four price-list layouts, comma decimals, SAP's reversed dates). It can be re-run, and suppliers or items SAP does not know are **flagged, not dropped**.
- **Re-costing works out SAP's own rule and checks it.** An item's cost is the average over all suppliers with a valid price on the costing date of price ÷ per × the TCURR rate. Before any submission, it reproduces SAP's costed BOM for all 12 products, and it is tested.
- Its own SQLite database with migrations. Prices are stored as **exact decimals with their currency**.
- An append-only audit trail, backup and restore, structured logs and a health check.

**Simulated (as the brief allows):**
- **Email:** notifications appear on the page under *Notifications*.
- **HTTPS:** a reverse proxy is documented and the secure-cookie setting is switched on by configuration.
- **Single sign-on:** not used; local accounts instead.
- **Writing to SAP:** the export file stands in for it.
- **Cloud hosting:** Docker on any server.

## Install and use

### Server (production, PR-1): one command
```bash
git clone https://github.com/ShafiqahNabila/c1-price-change-explainer-extended.git && cd c1-price-change-explainer-extended
cp .env.example .env     # set NUXT_ADMIN_EMAIL, NUXT_ADMIN_PASSWORD, NUXT_SESSION_SECRET, NUXT_LLM_API_KEY, LEGACY_DIR
docker compose up -d --build
```
Open http://localhost:3000 and sign in as the administrator from `.env`. This is the production build (`node .output/server/index.mjs`), not the
development server. Everything else, including backup, restore, rotating secrets and what to do when the AI or database is down, is in **[docs/runbook.md](docs/runbook.md)**.

### Windows (one computer): installer
Download `PriceChangeExplainerExtended-Setup-<version>.exe` from the [Releases page](https://github.com/ShafiqahNabila/c1-price-change-explainer-extended/releases).
Run it; if Windows says "Windows protected your PC", click **More info**, then **Run anyway**. Open it from the Start menu: the browser opens the
first-run page, where you enter your OpenAI key, choose the two legacy folders (or **Use sample data**) and create the first administrator.
The key is yours and OpenAI charges your account, about USD 0.006 per explanation ([cost estimate](submission/cost_estimate.md)).
Data and settings are kept in `%APPDATA%\PriceChangeExplainerExtended`.

### Try it with the sample data and demo accounts
The sample has products 200001 Rice Cooker 1.8L, 200004 Air Fryer 4L and 200006 Standing Fan 16in, and the suppliers that supply them.
Start with `NUXT_DEMO_ACCOUNTS=true` (sample data only; never in production). All demo accounts use the demo password `Demo-Password-2026`:

| Account | Role |
| --- | --- |
| `admin@demo.test` | administrator |
| `manager@demo.test` | item manager |
| `procurement@demo.test` | procurement |
| `bintang@demo.test` | supplier: Bintang Supplies |
| `dongguan@demo.test` | supplier: Dongguan Hengtai |
| `harmoni@demo.test` | supplier: Harmoni Industrial |

First question to try:
1. Sign in as Bintang and submit item 100018 Air Fryer Basket at MYR 12.40 from next month, with reason "Stainless steel coil up 8% at the mill".
2. Sign in as the manager and approve it.
3. Sign in as procurement, choose 200001 Rice Cooker 1.8L, set the date to that month and press **Explain with AI**.

## Demo video
A supplier submits a price, the item manager approves it, the SAP export, the procurement AI explanation and the audit trail. Typing and sign-ins are sped up. (2:58, silent with captions)

<video src="https://raw.githubusercontent.com/ShafiqahNabila/c1-price-change-explainer-extended/main/docs/demo/demo.mp4" controls width="100%"></video>

If the player does not appear, [open the video here](docs/demo/demo.mp4).

## Architecture
![Architecture](docs/architecture.png)

Yellow is the legacy system, read only; blue is new. The bold path shows how SAP stays in step without our system writing to its database. Approved prices go out as a CSV, the item manager enters them in SAP, re-creates the SAP downloads, and the next import reads them back.
Details, the path of one submission and the endpoints are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Run from source (developers)
Node.js 22.12 or later (`node -v`). Full steps in [DEVELOPING.md](DEVELOPING.md).
```bash
npm ci
cp .env.example .env          # NUXT_DEMO_ACCOUNTS=true and NUXT_LLM_PROVIDER=fake for a free local try
npm run dev                   # development, http://localhost:3000
npm run build && npm start    # production build
npm test                      # 50 unit tests; npm run test:e2e for the end-to-end journey
```

## Example
One submission and the answer it produced:
- **Submission:** Bintang Supplies, item 100018 Air Fryer Basket, from MYR 11.52 to MYR 12.40 per unit (+7.64%). Reason: "Stainless steel coil up 8% at the mill". The item manager approved it.
- **Procurement, 200001 Rice Cooker 1.8L:**
  - SAP now: MYR 61.6005. Re-costed from the effective date: MYR 61.8205, which is **+0.2200 (+0.36%)**. The basket cost is the average of 4 suppliers, so Bintang's +0.88 adds +0.22.
  - Against last year's BOM: MYR 58.0214, a change of +3.7991 (+6.55%).
  - The answer quotes the reason as *"Stainless steel coil up 8% at the mill" — Bintang Supplies, submission #1, effective <date>, submitted <date>*.
  - The check "re-costing without submissions reproduces SAP's cost" is shown as passed.

### Screens (taken by the end-to-end test on the production build)
**Item manager's approval queue:** previous and new price, change, the supplier's reason, a note, approve or reject.

![Approval queue](docs/img/manager-queue.png)

**Procurement's answer:** summary box, then one row per item with the reason status, the explanation and the source submission.

![Procurement answer](docs/img/procurement-answer.png)

**Supplier form on a phone (390 px wide):** labelled fields, plain-language errors and no sideways scrolling. The e2e test also
checks this width, keyboard access (the skip link takes the first Tab) and the error messages.

<img src="docs/img/supplier-phone.png" alt="Supplier form on a phone" width="300">

## Production readiness
| ID | How it is met | Where |
| --- | --- | --- |
| PR-1 | Dockerfile + `docker compose up -d`; production build; all settings from environment variables; Node.js 22 stated (`engines`) | `Dockerfile`, `docker-compose.yml`, `.env.example` |
| PR-2 | `GET /api/health` (app, database, schema version, last import; 503 if the database is down); JSON logs with request id; clean SIGTERM shutdown closes the database | `server/api/health.get.ts`, `server/middleware/01.request.ts`, `server/plugins/startup.ts` |
| PR-3 | SQLite on a volume, versioned migrations, exact decimal TEXT with currency, time zone rule (Asia/Kuala_Lumpur calendar dates) | `server/lib/db.ts`, runbook §2 |
| PR-4 | Every login, failed login, lock, submission, approval, rejection, withdrawal, price change, export, import and account change recorded with who, what, when, old and new value, reason and request id; triggers refuse UPDATE and DELETE | `server/lib/audit.ts`, `db.ts` |
| PR-5 | `scripts/backup.mjs` and `restore.mjs`; restore tested in every CI run | runbook §5, `scripts/backup-restore-test.mjs` |
| PR-6 | 4 roles; bcrypt (cost 12); httpOnly, sameSite=strict cookie, secure by setting; login rate limit and account lock; admin creates and disables accounts; no default password (first admin from setup or the environment) | `server/lib/auth.ts` |
| PR-7 | `requireUser(event, roles)` on every route; a supplier's vendor id comes only from its session; tested in the unit tests and through the API in the e2e test | `server/utils/guard.ts`, `tests/e2e` |
| PR-8 | pending → approved / rejected (with note) / withdrawn; takes effect on its date; double submissions refused (unique index + idempotency key); >30% flagged; suppliers see the status | `server/lib/workflow.ts` |
| PR-9 | Read-only, re-runnable import; SAP export CSV; unknown suppliers and items flagged | `server/lib/importer.ts`, `workflow.exportForSap` |
| PR-10 | zod schemas on every input; Vue output encoding (no `v-html`); 64 KB body limit | `server/utils/guard.ts`, middleware |
| PR-11 | CSP, nosniff, DENY framing, no-referrer; API rate limit; secrets scrubbed from logs; `npm audit --omit=dev --audit-level=high` in CI | middleware, `ci.yml` |
| PR-12 | Server-only calls with timeout, retry and fallback; per-user hourly limit; daily cost cap; versioned prompt; minimal fields; every cited reason, theme, number and word checked; each call logged | `server/lib/ai.ts`, `server/prompts/explain.ts` |
| PR-13 | Tests for re-costing, validation, permissions, the approval flow and AI controls, plus a Playwright e2e of the whole journey; `npm test`; GitHub Actions runs lint, type check, tests, build, e2e, backup test, load test and audit | `tests/`, `.github/workflows/ci.yml` |
| PR-14 | Responsive layout; labelled fields; keyboard and focus styles; skip link; plain-language errors; loading, empty and failure states; AA contrast colours; tested at 390 px and with the keyboard in the e2e test (screenshots above) | `app/`, `tests/e2e` |
| PR-15 | `scripts/loadtest.mjs`: 20 concurrent users for 30 s; p95 measured in CI (see [submission/capacity.md](submission/capacity.md)); the AI answer shows a seconds counter and falls back after 25 s | CI log |
| PR-16 | [docs/runbook.md](docs/runbook.md) | |
| PR-17 | Only name and work email stored; retention and PDPA points | runbook §10 |

## Time saved
Assumptions: a product of 18 items, 12 changed price, 3 to 4 suppliers each; one price change submitted per supplier per item.

**Procurement, one "why did the price go up?" question:**
| Step | Before (minutes) | After (minutes) |
| --- | --- | --- |
| Download the new BOM from SAP | 5 | 0 (imported) |
| Line up last year's BOM and work out each item's change | 30 | 0.1 (page loads in under 1 s, measured) |
| Find each changed item's reasons in Excel or emails | 30 | 0.5 (AI answer, under 30 s) |
| Check doubtful or conflicting information | 10 | 2 (only flagged items) |
| Write the answer | 10 | 3 |
| **Total** | **85** | **5.6** |

**Item manager, per price submission:**
| Step | Before (minutes) | After (minutes) |
| --- | --- | --- |
| Read the supplier email, find the item and the old price | 5 | 0 (shown in the queue) |
| Copy the price and reason into the Excel price list | 4 | 0 |
| Judge the change and the reason | 2 | 1 |
| Enter it in SAP | 3 | 3 (still manual, from the export file) |
| **Total** | **14** | **4** |

Time saved: about **79 minutes per question (93%)** and **10 minutes per submission (71%)**. For one product round of 40 submissions,
that is 40 × 10 = 400 minutes, plus 79 per question.

## Cost estimate
`gpt-6-luna`: about 4,000 input and 2,000 output tokens per explanation (output includes reasoning), which is about **USD 0.0014 per question**.
At 100 questions a month that is under USD 1. The daily cap `NUXT_AI_DAILY_COST_CAP_USD` limits the worst case. Details: [submission/cost_estimate.md](submission/cost_estimate.md).

## Evaluation
See [submission/evaluation.md](submission/evaluation.md). It covers 6 test questions with known answers on products kept out of the sample:
- a vague reason
- several suppliers
- a reason given only by a pending submission
- a large flagged change
- a planted prompt injection
- a currency change

Two models are compared.

## Security
- **Each supplier sees and changes only its own items and prices.** This is checked on the server, on every route, not only hidden in the page.
- **All input is validated on the server with zod.** Supplier text is only ever shown as text, never as HTML.
- **The AI key stays on the server.** It is never sent to the browser or written to logs.
- **Supplier reasons are treated as untrusted data.** Text that looks like an instruction is classed "suspect" and never used as a reason. Any AI statement that the data does not support is replaced before it is shown (tested).

## Assumptions, risks and limits
- **Assumptions:**
  - an item's cost follows SAP's rule (simple average of all suppliers valid on the date);
  - a supplier may only price items SAP already links to it in the price conditions;
  - effective dates are Malaysia calendar dates.
- **When not to trust the answer:**
  - an item marked *no specific reason given*;
  - a reason marked pending or "later date";
  - the Administration costing check is below 12/12;
  - SAP prices were changed after the last import.
- **Risks:**
  - suppliers who will not use the portal;
  - SAP drifting out of step if the item manager does not enter the exported prices;
  - SQLite suits one server and tens of users; a bigger rollout needs PostgreSQL.

## Improvement plan
**Prototype:**
- password reset by email (simulated today);
- single sign-on for staff;
- a supplier-side upload of a whole price list;
- PostgreSQL for several servers.

**Rollout:**
1. **Pilot (month 1).** Start with the 5 suppliers that cover the most spend. Create their accounts and run a 30-minute walkthrough.
2. **Suppliers who will not use the portal.** The item manager enters their emailed price *on their behalf* in a separate queue (to build next), with the email attached. Then every price change still has a reason and an audit record.
3. **Approval.** The item manager approves up to the 30% limit; above it, a procurement lead also approves (second approval, to build next).
4. **SAP.** The item manager enters approved prices weekly from the export. If volume grows, ask the SAP team for an LSMW or IDoc upload of the same file. That is the first step towards automating it, and it needs IT, not this system.

**Effort and cost.** About 2 weeks of development for the "on behalf" queue and the second approval. Hosting is about USD 10 a month for a small virtual machine, and AI usage is under USD 1 a month.

**Who has to change.** Suppliers, who move from email to the portal; the item manager, who approves instead of copying into Excel; procurement, who answers from the procurement page.

**Risks and mitigations.** Low supplier adoption: keep the email route through the item manager. Skipped SAP entries: the export tracks which approved prices have been exported, so gaps are visible.

## AI assistance
Built with an AI coding assistant (Claude) for code, tests and documentation drafts. I reviewed the code and can explain each part: the
re-costing rule and its check against SAP, the approval workflow, the role checks, the audit triggers and the AI answer checks.

## License
MIT. See [LICENSE](LICENSE).
