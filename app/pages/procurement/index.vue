<script setup lang="ts">
useHead({ title: 'Why did the price change?' })
const api = useApi()
interface Ev { id: string, supplier: string, effective: string, submittedAt: string, status: string, price: string, currency: string, per: number, previous: string | null, changePct: string | null, reason: string, applied: boolean }
interface Sp { vendorId: string, name: string, price: string, currency: string, per: number, myrUnit: string, from: string, effective: string | null }
interface Item { material: string, description: string, qty: string, uom: string, oldUnit: string | null, sapUnit: string, newUnit: string | null, vsSap: string, vsOld: string | null, shareVsSapPct: string | null, direction: string, suppliers: Sp[], flags: { kind: string, detail: string }[], evidence: Ev[] }
interface Cmp { product: string, description: string, date: string, sapCostingDate: string, verify: { ok: boolean, recostTotal: string, sapTotal: string, mismatches: unknown[] }, totals: Record<string, string | null>, items: Item[] }
interface Answer { headline: string, factLine: string, themes: { theme: string, summary: string, evidence_ids: string[] }[], items: { material: string, explanation: string, evidence_ids: string[], source: string }[], cautions: string[], checksPassed: boolean }
const products = ref<{ product: string, description: string }[]>([])
const product = ref('')
const date = ref(new Date().toISOString().slice(0, 10))
const pending = ref(false)
const cmp = ref<Cmp | null>(null)
const answer = ref<{ answer: Answer, meta: { mode: string, model: string, promptVersion: string, tokensIn: number, tokensOut: number, ms: number, error: string | null } } | null>(null)
const error = ref('')
const loading = ref(false)
const asking = ref(false)
const elapsed = ref(0)
onMounted(async () => {
  try { products.value = await api('/api/products') }
  catch (e) { error.value = (e as Error).message }
})
async function load() {
  if (!product.value) return
  error.value = ''
  answer.value = null
  loading.value = true
  try { cmp.value = await api(`/api/products/${product.value}`, { query: { date: date.value, pending: pending.value ? '1' : '0' } }) }
  catch (e) { error.value = (e as Error).message; cmp.value = null }
  finally { loading.value = false }
}
watch([product, date, pending], load)
const ev = computed(() => new Map((cmp.value?.items || []).flatMap(i => i.evidence.map(e => [e.id, { e, item: i }] as const))))
async function ask() {
  asking.value = true
  elapsed.value = 0
  const t = setInterval(() => elapsed.value++, 1000)
  try { answer.value = await api(`/api/products/${product.value}/explain`, { method: 'POST', body: { date: date.value, pending: pending.value } }) }
  catch (e) { error.value = (e as Error).message }
  finally { clearInterval(t); asking.value = false }
}
const itemOf = (m: string) => cmp.value?.items.find(i => i.material === m)
function status(x: { material: string, evidence_ids: string[] }) {
  const it = itemOf(x.material)
  if (x.evidence_ids.length) return { label: 'reason given', cls: 'good' }
  if (it?.evidence.some(e => e.applied)) return { label: 'no specific reason', cls: 'bad' }
  if (it?.evidence.length) return { label: 'not applied yet', cls: 'warn' }
  return { label: 'no submission', cls: '' }
}
const later = computed(() => [...new Set((cmp.value?.items || []).flatMap(i => i.evidence.filter(e => e.status === 'approved' && !e.applied).map(e => e.effective)))].sort())
const cls = (v: string | null | undefined) => (v === null || v === undefined ? '' : Number(v) > 0.00005 ? 'up' : Number(v) < -0.00005 ? 'down' : '')
</script>

<template>
  <div>
    <h1>Why did the product's price change?</h1>
    <div class="card grid">
      <div>
        <label for="product">Product</label>
        <select id="product" v-model="product">
          <option value="">Choose a product…</option>
          <option v-for="p in products" :key="p.product" :value="p.product">{{ p.product }} {{ p.description }}</option>
        </select>
      </div>
      <div>
        <label for="date">Re-cost on date</label>
        <input id="date" v-model="date" type="date">
      </div>
      <div>
        <label for="pending"><input id="pending" v-model="pending" type="checkbox" style="width:auto"> Include pending submissions (what-if)</label>
      </div>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="loading" aria-live="polite">Re-costing…</p>
    <p v-if="!product && !error" class="muted">Choose a product to see it re-costed with the suppliers' submitted prices.</p>
    <template v-if="cmp && !loading">
      <div class="card grid">
        <div class="stat"><span>Last year's BOM</span><b>MYR {{ money(cmp.totals.old) }}</b></div>
        <div class="stat"><span>SAP costed BOM ({{ cmp.sapCostingDate }})</span><b>MYR {{ money(cmp.totals.sap) }}</b></div>
        <div class="stat"><span>Re-costed on {{ cmp.date }}</span><b>MYR {{ money(cmp.totals.recost) }}</b></div>
        <div class="stat"><span>Change vs SAP now</span><b :class="cls(cmp.totals.vsSap)">{{ signed(cmp.totals.vsSap) }} ({{ cmp.totals.vsSapPct }}%)</b></div>
        <div class="stat"><span>Change vs last year</span><b :class="cls(cmp.totals.vsOld)">{{ signed(cmp.totals.vsOld) }} ({{ cmp.totals.vsOldPct }}%)</b></div>
      </div>
      <p :class="cmp.verify.ok ? 'ok' : 'warn'">
        <template v-if="cmp.verify.ok">Checked: re-costing without any submission reproduces SAP's cost (MYR {{ cmp.verify.recostTotal }}).</template>
        <template v-else>Re-costing does not reproduce SAP for {{ cmp.verify.mismatches.length }} item(s); treat the figures with care.</template>
      </p>

      <p v-if="later.length" class="warn">
        Approved prices not yet in effect on {{ cmp.date }}: from {{ later.join(', ') }}.
        <button v-for="d in later" :key="d" type="button" class="secondary" @click="date = d">Show {{ d }}</button>
      </p>

      <h2>Explanation</h2>
      <div class="card" aria-live="polite">
        <p class="actions">
          <button type="button" :disabled="asking" @click="ask">{{ asking ? `Asking the AI… ${elapsed}s` : 'Explain with AI' }}</button>
          <span class="muted">The AI only summarises the suppliers' submitted reasons; every reason is checked against the data before it is shown. Up to 30 seconds.</span>
        </p>
        <template v-if="answer">
          <p v-if="answer.meta.error" class="warn">{{ answer.meta.error }}</p>
          <div class="summary">
            <p class="summary-main">{{ answer.answer.factLine }}</p>
            <p v-if="answer.answer.headline !== answer.answer.factLine">{{ answer.answer.headline }}</p>
            <p class="muted">
              <template v-if="answer.meta.mode === 'ai'">
                <span class="pill" :class="answer.answer.checksPassed ? 'good' : 'warn'">{{ answer.answer.checksPassed ? '✓ every reason found in the submissions' : 'some AI statements removed: not supported by the data' }}</span>
                {{ answer.meta.model }} · prompt {{ answer.meta.promptVersion }} · {{ (answer.meta.ms / 1000).toFixed(1) }} s
              </template>
              <span v-else class="pill">rule-based summary, no AI</span>
            </p>
          </div>

          <template v-if="answer.answer.themes.length">
            <h3>Reasons given by suppliers, by theme</h3>
            <div class="table-wrap">
              <table class="compact">
                <colgroup><col style="width:18%"><col style="width:8%"><col style="width:24%"><col style="width:50%"></colgroup>
                <thead><tr><th>Theme</th><th class="num">Reasons</th><th>Items</th><th>What the suppliers said</th></tr></thead>
                <tbody>
                  <tr v-for="t in answer.answer.themes" :key="t.theme">
                    <td><b>{{ t.theme }}</b></td>
                    <td class="num">{{ t.evidence_ids.length }}</td>
                    <td>{{ [...new Set(t.evidence_ids.map(id => ev.get(id)?.item.description))].join(', ') }}</td>
                    <td>
                      <div v-if="t.summary && !/^\d/.test(t.summary)" class="muted">{{ t.summary }}</div>
                      <div v-for="id in t.evidence_ids" :key="id">
                        <span class="quote">“{{ ev.get(id)?.e.reason }}”</span>
                        <span class="muted"> {{ ev.get(id)?.e.supplier }} · #{{ id.slice(1) }} · from {{ ev.get(id)?.e.effective }}</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>

          <h3>Item by item</h3>
          <div class="table-wrap">
            <table class="compact">
              <colgroup><col style="width:17%"><col style="width:11%"><col style="width:14%"><col style="width:40%"><col style="width:18%"></colgroup>
              <thead><tr><th>Item</th><th class="num">Effect vs SAP</th><th>Reason</th><th>Explanation</th><th class="hide-sm">Source</th></tr></thead>
              <tbody>
                <tr v-for="x in answer.answer.items" :key="x.material">
                  <td><b>{{ x.material }}</b><br><span class="muted">{{ itemOf(x.material)?.description }}</span></td>
                  <td class="num" :class="cls(itemOf(x.material)?.vsSap)">{{ signed(itemOf(x.material)?.vsSap) }}</td>
                  <td><span class="pill" :class="status(x).cls">{{ status(x).label }}</span></td>
                  <td>{{ x.explanation }} <span v-if="x.source !== 'ai' && answer.meta.mode === 'ai'" class="pill warn" :title="x.source">rule text</span></td>
                  <td class="muted hide-sm">
                    <div v-for="id in x.evidence_ids" :key="id">#{{ id.slice(1) }} {{ ev.get(id)?.e.supplier }}<br>submitted {{ ev.get(id)?.e.submittedAt.slice(0, 10) }}</div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <template v-if="answer.answer.cautions.length">
            <h3>Cautions</h3>
            <table class="compact"><tbody><tr v-for="c in answer.answer.cautions" :key="c"><td style="width:2em">⚠</td><td>{{ c }}</td></tr></tbody></table>
          </template>
        </template>
      </div>

      <h2>Items (largest effect first)</h2>
      <div class="table-wrap">
        <table class="compact">
          <thead><tr><th>Item</th><th class="num hide-sm">Last year</th><th class="num">SAP now</th><th class="num">Re-costed</th><th class="num">Qty</th><th class="num">Effect vs SAP</th><th class="num hide-sm">Share</th><th class="num">Effect vs last year</th><th>Submitted reasons</th></tr></thead>
          <tbody>
            <tr v-for="i in cmp.items" :key="i.material">
              <td><b>{{ i.material }}</b> {{ i.description }}<br><span v-for="f in i.flags" :key="f.detail" class="pill warn" :title="f.detail">{{ f.kind.replaceAll('_', ' ') }}</span></td>
              <td class="num hide-sm">{{ money(i.oldUnit, 5) }}</td><td class="num">{{ money(i.sapUnit, 5) }}</td><td class="num">{{ money(i.newUnit, 5) }}</td>
              <td class="num">{{ Number(i.qty) }} {{ i.uom }}</td>
              <td class="num" :class="cls(i.vsSap)">{{ signed(i.vsSap) }}</td><td class="num hide-sm">{{ i.shareVsSapPct ? i.shareVsSapPct + '%' : '' }}</td>
              <td class="num" :class="cls(i.vsOld)">{{ signed(i.vsOld) }}</td>
              <td>
                <span v-if="!i.evidence.length" class="muted">no submission</span>
                <details v-else>
                  <summary>{{ i.evidence.length }} submission(s)</summary>
                  <table class="inner">
                    <thead><tr><th>#</th><th>Supplier</th><th class="num">Price</th><th>From</th><th>Reason</th><th>Status</th></tr></thead>
                    <tbody>
                      <tr v-for="e in i.evidence" :key="e.id">
                        <td>{{ e.id.slice(1) }}</td><td>{{ e.supplier }}</td><td class="num">{{ e.currency }} {{ e.price }}/{{ e.per }}</td><td class="nowrap">{{ e.effective }}</td>
                        <td class="quote">“{{ e.reason }}”</td>
                        <td><span class="pill" :class="e.applied ? 'good' : 'warn'">{{ e.applied ? 'applied' : e.status === 'pending' ? 'pending' : 'later date' }}</span></td>
                      </tr>
                    </tbody>
                  </table>
                </details>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
