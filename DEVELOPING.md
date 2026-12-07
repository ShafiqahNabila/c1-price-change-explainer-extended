# Developing

## Requirements
- **Node.js 22.12 or later** (`node -v`), npm 10. Windows, macOS or Linux.
- Docker Desktop, only for the production container.
- Optional: an OpenAI key. Without one, use `NUXT_LLM_PROVIDER=fake` (free stand-in model) or `none` (rule-based answers).

## Clone and run (Windows PowerShell)
```powershell
git clone https://github.com/ShafiqahNabila/c1-price-change-explainer-extended.git
cd c1-price-change-explainer-extended
Copy-Item .env.example .env      # edit: for a free local try set NUXT_DEMO_ACCOUNTS=true and NUXT_LLM_PROVIDER=fake
npm ci
npm run dev                      # http://localhost:3000 (development server, hot reload)
```
Production build locally: `npm run build` then `npm start` (that runs `node .output/server/index.mjs`).
Production container: `docker compose up -d --build` (see [docs/runbook.md](docs/runbook.md)).

**Data.** By default the app imports `sample_data/` (products 200001, 200004 and 200006). To use the real legacy folders, set
`NUXT_LEGACY_EXPORT_DIR` to the legacy system's `exports` folder and `NUXT_LEGACY_COMPANY_DIR` to its `company_files` folder. With Docker, set
`LEGACY_DIR` to the folder that contains both. The demo accounts (`NUXT_DEMO_ACCOUNTS=true`) and their password are listed in the README.

The database is `./.data/app.sqlite`. Delete the `.data` folder to start from scratch.

## Tests
```powershell
npm test               # 50 unit tests (vitest), about 40 s; no key, no cost
npm run build
npx playwright install chromium
npm run test:e2e       # end-to-end journey against the production build
node scripts/backup-restore-test.mjs
npm run lint
npm run typecheck
```
The unit tests cover:
- re-costing, including that it reproduces SAP;
- validation;
- permissions;
- the approval flow, double submissions, flags, the audit trail and the export;
- login lockout;
- the import;
- the AI controls, using a stand-in model that lies on purpose, a prompt injection, a timeout or error, the hourly limit and the cost cap.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, type check, unit tests, build, the backup/restore test, the e2e test,
the 20-user load test and `npm audit --omit=dev --audit-level=high` on every push.

## Evaluation (uses your key, costs a few US cents)
```powershell
$env:NUXT_LLM_API_KEY="..."; node scripts/evaluate.mjs --models gpt-6-luna gpt-5.6-luna
```
It needs the full legacy folders (the test products are not in the sample). Results go to `submission/evaluation_results.md`.

## Windows installer
Created automatically: create a GitHub Release with a new tag (for example `v1.0.0`). `.github/workflows/release.yml` then:
1. builds on a Windows runner;
2. bundles `node.exe`, the production build, `sample_data/` and `installer/launcher.mjs`;
3. smoke-tests the bundle;
4. runs Inno Setup (`installer/PriceChangeExplainerExtended.iss`);
5. attaches `PriceChangeExplainerExtended-Setup-<version>.exe` to the release.

The installer has no `.env`, no key, no accounts and no full company data. The first-run page asks for the key, the folders or the sample, and
the first administrator, and saves them in `%APPDATA%\PriceChangeExplainerExtended\settings.json`.

## Working rules
- Work on a branch and open a pull request that says what changed and how you checked it. CI must be green.
- Never commit `.env`, keys, the database, backups or the company's files. Before pushing:
  `git ls-files | Select-String -Pattern '(^|/)\.env$'` and `git grep -n -I -E "sk-[A-Za-z0-9_-]{20,}"` must print nothing.
- A schema change is a new entry in `MIGRATIONS` (`server/lib/db.ts`); never edit an applied migration.
- If you change an endpoint or a permission, update ARCHITECTURE.md in the same pull request.

## Where things live
| To change | Edit |
| --- | --- |
| Pages | `app/pages/*`, layout `app/layouts/default.vue`, styles `app/assets/main.css` |
| Who may call a route | the `requireUser(event, [...roles])` line in `server/api/**` |
| Validation rules | `submissionSchema` in `server/lib/workflow.ts`, `userCreateSchema` in `server/lib/auth.ts` |
| Approval workflow, flags, SAP export | `server/lib/workflow.ts` |
| Costing rule | `server/lib/costing.ts` |
| Legacy file reading and import | `server/lib/legacy.ts`, `server/lib/xlsx.ts`, `server/lib/importer.ts` |
| Database schema | `server/lib/db.ts` (`MIGRATIONS`) |
| AI prompt (change `PROMPT_VERSION` too) | `server/prompts/explain.ts` |
| AI limits, checks, fallback, prices | `server/lib/ai.ts`; limits via `NUXT_AI_*` settings |
| Security headers, rate limit, logs | `server/middleware/01.request.ts`, `server/lib/log.ts` |
| Settings | `server/lib/config.ts`, `.env.example` |
| Installer | `installer/`, `.github/workflows/release.yml` |
