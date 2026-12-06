# Runbook: Supplier price portal (price-change-explainer-extended)

For the person who installs and runs the system. Requirement IDs (PR-x) refer to the project brief.

## 1. Install (PR-1)
Needs Docker (with Compose) on a Linux or Windows server, 1 CPU, 1 GB RAM, 1 GB disk. Node.js is inside the image (Node.js 22 LTS).

```bash
git clone https://github.com/ShafiqahNabila/c1-price-change-explainer-extended.git
cd c1-price-change-explainer-extended
cp .env.example .env        # then edit it, see section 2
docker compose up -d --build
```
Open `http://<server>:3000`. The first start creates the database, runs the migrations and imports the legacy files (about 1 second).

Without Docker (Node.js 22.12 or later): `npm ci && npm run build && node .output/server/index.mjs`.
Windows users can use the installer on the Releases page instead (one computer, see README).

## 2. Configuration
All settings are environment variables in `.env` (template: `.env.example`). The ones you must set:

| Setting | What to put |
| --- | --- |
| `NUXT_ADMIN_EMAIL`, `NUXT_ADMIN_PASSWORD` | the first administrator (used only while there are no accounts). 12+ characters with upper case, lower case and a number. Remove the password from `.env` after the first start. |
| `NUXT_SESSION_SECRET` | a long random text (`openssl rand -hex 32`) |
| `NUXT_LLM_API_KEY` | the OpenAI key (server side only) |
| `LEGACY_DIR` | folder on the server holding `exports/` and `company_files/` from the legacy SAP system; mounted read only |
| `NUXT_COOKIE_SECURE` | `true` when users reach the system over HTTPS (production) |

Time zone: effective dates are calendar dates in `NUXT_BUSINESS_TZ` (default Asia/Kuala_Lumpur). A price with effective date 2027-01-01 applies from 00:00 Malaysia time on 1 January 2027. Timestamps (submitted, approved, audit) are stored in UTC (ISO 8601) and shown as UTC.

**HTTPS (simulated in this project):** put a reverse proxy in front, for example Caddy: `portal.example.com { reverse_proxy 127.0.0.1:3000 }`. Then set `NUXT_COOKIE_SECURE=true`, and publish port 3000 only on 127.0.0.1 (`"127.0.0.1:3000:3000"` in `docker-compose.yml`).

## 3. Start and stop
```bash
docker compose up -d          # start (also after a reboot: restart: unless-stopped)
docker compose stop           # stop cleanly (SIGTERM, the database is closed)
docker compose restart app
docker compose ps             # STATUS shows (healthy) when /api/health answers
```
Data is in the Docker volume `appdata` (`/data` in the container) and survives restarts and image updates.

**Update:** `git pull && docker compose up -d --build`. Migrations run automatically on start; take a backup first.

## 4. Users
- **First administrator:** set `NUXT_ADMIN_EMAIL` and `NUXT_ADMIN_PASSWORD` before the first start. Or open the site from the server itself (`http://127.0.0.1:3000`), which shows the *First-time setup* page while no account exists.
- **Other accounts:** Administration → *Create an account*. Choose the role:
  - **supplier:** must be linked to a supplier from the SAP vendor list; it only ever sees that supplier's items.
  - **item manager**
  - **procurement**
  - **administrator**

  Give the first password to the person privately.
- **Disable an account:** Administration → *Disable*. This also ends its sessions. The last active administrator cannot be disabled.
- **Locked account:** 5 wrong passwords lock the account for 15 minutes (`NUXT_LOGIN_MAX_FAILURES`, `NUXT_LOCK_MINUTES`). To reset a password: `PATCH /api/admin/users/<id>` with `{"password": "..."}` as an administrator, or disable and recreate the account.
- **Demo accounts** exist only when `NUXT_DEMO_ACCOUNTS=true` (sample data, demo video). Never in production.

## 5. Backup and restore (PR-5)
Backup, an online and consistent copy made with the SQLite backup API:
```bash
docker compose exec app node scripts/backup.mjs
# -> /data/backups/app-<timestamp>.sqlite
docker compose cp app:/data/backups ./backups      # copy off the server
```
Schedule it daily (cron: `0 2 * * * cd /srv/portal && docker compose exec -T app node scripts/backup.mjs`) and keep 30 days.

Restore:
```bash
docker compose stop app
docker compose run --rm app node scripts/restore.mjs /data/backups/app-<timestamp>.sqlite
docker compose start app
```
`restore.mjs` checks the backup's integrity first and keeps the replaced database as `app.sqlite.before-restore-<time>`.
**Tested:** `node scripts/backup-restore-test.mjs` (run in every CI build) makes a submission, backs up, adds a second submission, restores, and checks the first is back and the second is gone.

## 6. Rotating secrets
- **OpenAI key:** create a new key at OpenAI, put it in `.env` (`NUXT_LLM_API_KEY`), run `docker compose up -d` (the app restarts with it), then revoke the old key.
- **Session secret:** change `NUXT_SESSION_SECRET` and restart. To sign everyone out at once, also run `docker compose exec app node -e "require('better-sqlite3')('/data/app.sqlite').exec('DELETE FROM sessions')"`.
- **A user's password:** see section 4.
- **Leaked key in Git:** revoke it at the provider first; deleting the file is not enough.

## 7. Reading logs
```bash
docker compose logs -f app
docker compose logs app | grep '"level":"error"'
docker compose logs app | grep <request-id>
```
Logs are JSON, one line per event:
- each line has `time`, `level`, `msg`, and `requestId` for requests;
- every response carries an `X-Request-Id` header, so a user can quote it.

Passwords, keys, cookies and emails are never logged. AI calls are logged as `msg:"ai.call"` with model, tokens, milliseconds and cost, and are also kept in the `ai_calls` table.

The **audit trail** is in Administration → *Audit trail*. It records every login, submission, approval, rejection, price change, export and account change. It is append-only: the database refuses changes and deletions.

## 8. When something is down
| Symptom | What to do |
| --- | --- |
| **The AI is down, slow or out of credit** | Nothing breaks. Procurement still gets the re-costed comparison and every supplier reason, with a rule-based summary and a note saying why the AI was not used. Check the `ai.call` log lines for the status. Fix the key or credit; to stop calling the AI, set `NUXT_LLM_PROVIDER=none` and restart. |
| **Daily AI budget used up** | This is expected protection. Raise `NUXT_AI_DAILY_COST_CAP_USD` if needed. |
| **The database is down** (`/api/health` returns 503 with `database.status: down`) | Check disk space (`df -h`) and the volume. Restart the app. If the file is damaged, restore the latest backup (section 5). |
| **Import failed** (Administration shows *failed*, or the health check's `lastImport.status` is `failed`) | Check that `LEGACY_DIR` contains `exports/` with the 6 SAP files and `company_files/`. Re-create the SAP downloads in the legacy system, then press *Run the import again*. Submissions are never affected. |
| **Costing check not 12 of 12** | The SAP downloads and the price lists disagree, or the files changed. Look at the flagged records on the Administration page. |
| **Users get "Too many requests"** | The rate limit is 300 API requests per minute per address. Behind a proxy, make sure it sends `X-Forwarded-For`. |
| **The page does not open** | Run `docker compose ps` and `curl -s localhost:3000/api/health`; check `docker compose logs app`. |

## 9. Keeping SAP in step (we cannot write to SAP)
1. The item manager approves prices in the portal.
2. Approved prices → *Download new approved prices* produces `approved_prices_for_SAP_<date>.csv`, one row per approved price, in SAP condition format.
3. The item manager enters them in SAP (ME12 / MEK1), with the reason in the condition text.
4. In the legacy system: EXPORT → *Re-create SAP downloads*.
5. In the portal: Administration → *Run the import again*. The costing check should stay at 12 of 12.

Each export marks its rows as exported, so they are not exported twice.

## 10. Data protection (PR-17, PDPA 2010)
- **Personal data held:** name and work email of each account holder, and their actions in the audit trail. No phone numbers, addresses or ID numbers. Supplier company data (name, country, currency) comes from SAP.
- **Purpose:** supplier price submissions and approval only (PDPA General and Notice Principles). Tell suppliers this when creating their account.
- **Retention:**
  - accounts: disabled accounts are kept for 7 years with the audit trail, for price and audit history (tax and audit records);
  - sessions: expire after 8 hours;
  - backups: kept 30 days;
  - AI call log: no personal data.
- **AI provider:** only item descriptions, supplier company names, prices and reasons are sent; no account names or emails.
- **Access and correction requests:** the administrator can show and correct a user's name and email. Audit entries are not changed.
- **Security Principle:**
  - passwords hashed with bcrypt;
  - HTTPS through the proxy;
  - role-based access;
  - the database is on the server's volume, readable only by the app user.
