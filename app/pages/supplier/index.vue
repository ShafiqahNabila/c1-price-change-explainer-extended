<script setup lang="ts">
useHead({ title: 'Submit a price' })
const api = useApi()
interface Item { material: string, description: string, uom: string, current: { price: string, currency: string, per: number, effective: string | null } | null }
const data = ref<{ today: string, items: Item[] } | null>(null)
const loadError = ref('')
const form = reactive({ material: '', price: '', currency: 'MYR', per: '1', effectiveDate: '', reason: '' })
const errors = reactive<Record<string, string>>({})
const message = ref('')
const error = ref('')
const busy = ref(false)
let key = ''

async function load() {
  try { data.value = await api('/api/supplier-items') }
  catch (e) { loadError.value = (e as Error).message }
}
onMounted(load)

const selected = computed(() => data.value?.items.find(i => i.material === form.material))
watch(() => form.material, () => {
  const c = selected.value?.current
  if (c) { form.currency = c.currency; form.per = String(c.per) }
})
const changePct = computed(() => {
  const c = selected.value?.current
  if (!c || !form.price || c.currency !== form.currency || !Number(form.price)) return null
  return ((Number(form.price) / Number(form.per)) / (Number(c.price) / c.per) - 1) * 100
})

function validate() {
  for (const k of Object.keys(errors)) delete errors[k]
  if (!form.material) errors.material = 'Choose an item.'
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(form.price) || Number(form.price) <= 0) errors.price = 'Enter a price above zero, for example 12.50.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.effectiveDate)) errors.effectiveDate = 'Choose the date the price starts.'
  if (form.reason.trim().length < 10) errors.reason = 'Please explain why the price changes (at least 10 characters).'
  return !Object.keys(errors).length
}

async function submit() {
  message.value = ''
  error.value = ''
  if (!validate()) return
  busy.value = true
  key ||= crypto.randomUUID().replace(/-/g, '')
  try {
    const r = await api<{ id: number, flagged: number, flag_reason: string | null }>('/api/submissions', { method: 'POST', body: { ...form, per: Number(form.per), idempotencyKey: key } })
    message.value = `Submission #${r.id} sent. The item manager will approve or reject it${r.flagged ? ` (flagged for review: ${r.flag_reason})` : ''}.`
    form.price = ''
    form.reason = ''
    key = ''
    await load()
  }
  catch (e) { error.value = (e as Error).message }
  finally { busy.value = false }
}
</script>

<template>
  <div>
    <h1>Submit a new price</h1>
    <p v-if="loadError" class="error" role="alert">{{ loadError }}</p>
    <p v-else-if="!data" aria-live="polite">Loading your items…</p>
    <template v-else>
      <p v-if="!data.items.length" class="warn">No items are linked to your company in SAP. Contact the item manager.</p>
      <form v-else class="card" novalidate @submit.prevent="submit">
        <div class="grid">
          <div>
            <label for="material">Item</label>
            <select id="material" v-model="form.material" :aria-invalid="!!errors.material" aria-describedby="material-err">
              <option value="">Choose an item…</option>
              <option v-for="i in data.items" :key="i.material" :value="i.material">{{ i.material }} {{ i.description }}</option>
            </select>
            <p v-if="errors.material" id="material-err" class="error">{{ errors.material }}</p>
            <p v-if="selected?.current" class="muted">Current price: {{ selected.current.currency }} {{ selected.current.price }} per {{ selected.current.per }} (since {{ selected.current.effective }})</p>
          </div>
          <div>
            <label for="price">New price</label>
            <input id="price" v-model.trim="form.price" inputmode="decimal" :aria-invalid="!!errors.price" aria-describedby="price-err">
            <p v-if="errors.price" id="price-err" class="error">{{ errors.price }}</p>
            <p v-if="changePct !== null" class="muted" aria-live="polite">Change: {{ changePct > 0 ? '+' : '' }}{{ changePct.toFixed(2) }}%<span v-if="Math.abs(changePct) > 30"> (large change: it will be flagged for review)</span></p>
          </div>
          <div>
            <label for="currency">Currency</label>
            <select id="currency" v-model="form.currency"><option>MYR</option><option>USD</option><option>EUR</option><option>CNY</option></select>
          </div>
          <div>
            <label for="per">Price per</label>
            <select id="per" v-model="form.per"><option value="1">1 unit</option><option value="100">100 units</option><option value="1000">1000 units</option></select>
          </div>
          <div>
            <label for="date">Effective date</label>
            <input id="date" v-model="form.effectiveDate" type="date" :min="data.today" :aria-invalid="!!errors.effectiveDate" aria-describedby="date-err date-help">
            <p id="date-help" class="muted">Malaysia time (Asia/Kuala_Lumpur).</p>
            <p v-if="errors.effectiveDate" id="date-err" class="error">{{ errors.effectiveDate }}</p>
          </div>
        </div>
        <label for="reason">Reason for the change (required)</label>
        <textarea id="reason" v-model="form.reason" maxlength="500" :aria-invalid="!!errors.reason" aria-describedby="reason-err reason-help" />
        <p id="reason-help" class="muted">Say what changed, for example "Copper price up 9% since June (LME)". Vague reasons such as "price up" cannot be used to explain prices to customers.</p>
        <p v-if="errors.reason" id="reason-err" class="error">{{ errors.reason }}</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <p v-if="message" class="ok" role="status">{{ message }}</p>
        <p><button type="submit" :disabled="busy">{{ busy ? 'Sending…' : 'Submit price' }}</button></p>
      </form>
      <h2>My items and current prices</h2>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Item</th><th>Description</th><th class="num">Current price</th><th class="hide-sm">Since</th></tr></thead>
          <tbody>
            <tr v-for="i in data.items" :key="i.material">
              <td>{{ i.material }}</td><td>{{ i.description }}</td>
              <td class="num">{{ i.current ? `${i.current.currency} ${i.current.price} / ${i.current.per}` : '–' }}</td>
              <td class="hide-sm">{{ i.current?.effective || '–' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
