// PR-15 measurement: 20 users at once for 30 s against a running production build.
//   BASE_URL=http://127.0.0.1:3000 USERS=20 SECONDS=30 node scripts/loadtest.mjs
// Signs in demo accounts (NUXT_DEMO_ACCOUNTS=true) and requests pages and API reads
// (not the AI answer). Prints p50/p95/max per route and fails if p95 >= 1000 ms.
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000'
const USERS = Number(process.env.USERS || 20)
const SECONDS = Number(process.env.SECONDS || 30)
const PW = process.env.DEMO_PASSWORD || 'Demo-Password-2026'
const accounts = ['procurement@demo.test', 'manager@demo.test', 'bintang@demo.test', 'dongguan@demo.test', 'harmoni@demo.test']
const routes = {
  supplier: ['/supplier', '/api/supplier-items', '/api/submissions'],
  item_manager: ['/manager', '/api/submissions?status=pending', '/api/products/200001'],
  procurement: ['/procurement', '/api/products', '/api/products/200001', '/api/products/200004'],
}
const times = {}
let errors = 0
async function user(i) {
  const email = accounts[i % accounts.length]
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PW }) })
  if (!r.ok) throw new Error(`login failed for ${email}: ${r.status}`)
  const cookie = r.headers.get('set-cookie').split(';')[0]
  const { user } = await r.json()
  const mine = routes[user.role]
  const end = Date.now() + SECONDS * 1000
  let k = 0
  while (Date.now() < end) {
    const path = mine[k++ % mine.length]
    const t = performance.now()
    const res = await fetch(BASE + path, { headers: { cookie } })
    await res.arrayBuffer()
    const ms = performance.now() - t
    if (!res.ok) errors++
    ;(times[path.split('?')[0]] ||= []).push(ms)
  }
}
const q = (a, p) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))]
await Promise.all(Array.from({ length: USERS }, (_, i) => user(i)))
const all = Object.values(times).flat()
const lines = [`| Route | Requests | p50 ms | p95 ms | max ms |`, `| --- | --- | --- | --- | --- |`]
for (const [p, a] of Object.entries(times)) lines.push(`| ${p} | ${a.length} | ${q(a, 0.5).toFixed(0)} | ${q(a, 0.95).toFixed(0)} | ${Math.max(...a).toFixed(0)} |`)
lines.push(`| **all** | ${all.length} | ${q(all, 0.5).toFixed(0)} | ${q(all, 0.95).toFixed(0)} | ${Math.max(...all).toFixed(0)} |`)
console.log(`${USERS} concurrent users for ${SECONDS} s against ${BASE}; errors: ${errors}\n`)
console.log(lines.join('\n'))
if (q(all, 0.95) >= 1000 || errors) process.exit(1)
