from lib import SVG
s = SVG(1700, 1080)
s.text(30, 42, 'Scenario 2 · Supplier price portal (price change explainer extended)', 24, 700, '#0F2A47')
s.text(30, 66, 'Architecture and data flow: suppliers submit prices with a reason, the item manager approves, procurement gets the re-costed product and an explanation', 13.5, 400, '#4A5A6A')

# users
s.band(30, 90, 1640, 125, 'user', 'USERS', 'browser on phone or desktop · each role sees only its own pages')
for i, (t, l) in enumerate([
    ('Supplier', ['submits price + required reason', 'sees only its own items']),
    ('Item manager', ['approves or rejects (with note)', 'downloads the SAP export file']),
    ('Procurement', ['re-costs a product on a date', 'asks for the AI explanation']),
    ('Administrator', ['accounts and legacy import', 'audit trail']),
]):
    s.box(55 + i * 405, 140, 380, 62, 'user', t, l[:1] + [] if False else [l[0] + ' · ' + l[1]], title_size=13.5)

s.box(55, 240, 1590, 44, 'muted', 'Reverse proxy (HTTPS)  ·  simulated; secure cookies switched on by NUXT_COOKIE_SECURE=true', [], dashed=True, title_size=12.5)
s.arrow([(850, 205), (850, 238)])

# new app
s.band(30, 310, 1330, 480, 'new', 'NEW · NUXT 4 APP', 'Node.js 22 · Docker or Windows installer')
s.box(55, 375, 290, 112, 'core', 'Pages', ['`app/pages`  Vue', 'login, setup, supplier, approval queue,', 'procurement, administration', 'labelled fields, keyboard, phone width'], num=1)
s.box(375, 375, 290, 112, 'core', 'Request checks', ['`server/middleware/01.request.ts`', 'request id + JSON logs', 'security headers · rate limit', '64 KB body limit'], num=2)
s.box(695, 375, 640, 112, 'core', 'API routes  ·  access checked on every route', ['`server/api/*`  +  `requireUser(event, roles)` + CSRF token on every change', 'supplier’s vendor comes from its session, never from the request', 'zod validation of every input · plain-language errors', 'sessions: bcrypt passwords, httpOnly cookie, lock after 5 failures'], num=3)
s.box(55, 530, 290, 120, 'core', 'Approval workflow', ['`workflow.ts`', 'pending \u2192 approved / rejected', 'no double submissions', 'flag > 30%, currency change', 'SAP export CSV'], num=4)
s.box(375, 530, 290, 120, 'core', 'Re-costing', ['`costing.ts`  (exact decimals)', 'same rule as SAP:', 'average of suppliers\u2019 price \u00f7 per \u00d7 rate', '\u2713 reproduces SAP for 12 of 12', 'approved price applies from its date'], num=5)
s.box(695, 530, 320, 120, 'core', 'Legacy import job', ['`importer.ts` \u00b7 `legacy.ts` \u00b7 `xlsx.ts`', 'read only, can be run again', 'unknown suppliers and items', 'flagged, never dropped'], num=6)
s.box(1045, 530, 290, 120, 'core', 'AI explanation', ['`ai.ts` \u00b7 prompt `explain_v1`', 'server only \u00b7 timeout \u00b7 retry \u00b7 fallback', 'user hourly limit \u00b7 daily cost cap', 'every reason, number, word checked', 'reasons sent as data, never followed'], num=7)
s.cyl(300, 680, 440, 100, 'new', 'SQLite database  (volume /data)', ['users \u00b7 sessions \u00b7 submissions \u00b7 legacy tables \u00b7 ai_calls', 'audit_log: append only (database refuses edits)  \u00b7  migrations'])
s.box(1045, 680, 290, 100, 'muted', 'Operations', ['`GET /api/health` (app + database)', 'JSON logs with request id', 'backup + restore (tested in CI)', 'runbook \u00b7 settings from environment'], num=8)

# external
s.box(1395, 530, 275, 120, 'ext', 'OpenAI API', ['model from NUXT_LLM_MODEL', '(gpt-6-luna)', 'key only on the server'])

# legacy
s.band(30, 830, 1640, 165, 'legacy', 'LEGACY SYSTEM', 'unchanged \u00b7 its database is never accessed')
s.box(55, 890, 300, 88, 'legacy', 'exports/  (SAP downloads)', ['costed BOM \u00b7 price conditions', 'vendors \u00b7 items \u00b7 exchange rates'])
s.box(385, 890, 300, 88, 'legacy', 'company_files/  (Excel)', ['price lists (4-decimal prices)', 'last year\u2019s product BOM sheets'])
s.cyl(860, 882, 140, 100, 'danger', 'SQL Server', ['NO ACCESS'])
s.box(1045, 890, 290, 88, 'legacy', 'SAP (display only)', ['ME12 / MEK1 price entry', 'EXPORT \u2192 re-create downloads'])
s.box(1395, 890, 260, 88, 'legacy', 'Item manager', ['types the approved prices', 'into SAP by hand'])
s.add('<path d="M1000,934 L1045,934" stroke="#C0392B" stroke-width="1.5" stroke-dasharray="4 3"/>')

# arrows: users -> proxy -> pages -> checks -> API
s.arrow([(320, 284), (320, 373)])
s.arrow([(345, 431), (373, 431)])
s.arrow([(665, 431), (693, 431)])
# API -> services (bus)
s.add('<path d="M1015,487 L1015,508 M200,508 L1190,508" fill="none" stroke="#4A5A6A" stroke-width="1.8"/>')
for x in (200, 520, 855, 1190):
    s.arrow([(x, 508), (x, 528)])
# services -> database
s.arrow([(200, 650), (200, 730), (298, 730)])
s.arrow([(520, 650), (520, 678)])
s.arrow([(720, 650), (720, 690)])
s.arrow([(1065, 650), (1065, 665), (745, 665), (745, 715), (742, 715)])
s.text(1072, 680, 'ai_calls log', 10.5, 600, '#4A5A6A', 'start')
# AI <-> OpenAI
s.arrow([(1335, 575), (1393, 575)], 'HTTPS', lx=1364, ly=568)
s.arrow([(1393, 615), (1337, 615)], 'JSON', lx=1364, ly=632)
# legacy files -> import (read only)
s.arrow([(205, 888), (205, 838), (880, 838), (880, 652)], color='#C98A00', dashed=True)
s.arrow([(535, 888), (535, 850), (960, 850), (960, 652)], 'read only', color='#C98A00', dashed=True, lx=760, ly=868)
# SAP loop
s.arrow([(100, 650), (100, 812), (1525, 812), (1525, 888)], 'approved_prices_for_SAP.csv', color='#B06A00', lx=1250, ly=806, width=2.4)
s.arrow([(1395, 934), (1337, 934)], 'enters', color='#B06A00', lx=1366, ly=926, width=2.4)

s.legend(30, 1018, [('user', 'users'), ('new', 'new system'), ('ext', 'outside service'), ('legacy', 'legacy, read only'), ('danger', 'not allowed')])
s.text(30, 1062, 'SAP stays in step without writing to it: approved prices → CSV → item manager enters them in SAP → re-create SAP downloads → import again (costing check shows 12/12).', 12, 400, '#4A5A6A')
open(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', 'architecture.svg'), 'w', encoding='utf-8').write(s.render())
