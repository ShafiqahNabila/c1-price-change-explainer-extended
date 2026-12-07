<script setup lang="ts">
useHead({ title: 'Approval queue' })
const api = useApi()
type Row = Record<string, string | number | null>
const rows = ref<Row[] | null>(null)
const error = ref('')
const message = ref('')
const reasons = reactive<Record<number, string>>({})
const busy = ref<number | null>(null)
async function load() {
  try { rows.value = await api('/api/submissions', { query: { status: 'pending' } }) }
  catch (e) { error.value = (e as Error).message }
}
onMounted(load)
async function decide(id: number, decision: 'approve' | 'reject') {
  error.value = ''
  message.value = ''
  if (decision === 'reject' && (reasons[id] || '').trim().length < 5) { error.value = `Give a reason for rejecting #${id} (at least 5 characters).`; return }
  busy.value = id
  try {
    await api(`/api/submissions/${id}/decision`, { method: 'POST', body: { decision, reason: reasons[id] || undefined } })
    message.value = `Submission #${id} ${decision === 'approve' ? 'approved' : 'rejected'}.`
    await load()
  }
  catch (e) { error.value = (e as Error).message }
  finally { busy.value = null }
}
</script>

<template>
  <div>
    <h1>Price submissions waiting for a decision</h1>
    <p class="muted">Check that the reason explains the change. An approved price becomes the supplier's latest price on its effective date and goes into the SAP export file.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="message" class="ok" role="status">{{ message }}</p>
    <p v-if="!rows && !error" aria-live="polite">Loading…</p>
    <p v-else-if="rows && !rows.length" class="card">Nothing is waiting. New submissions appear here.</p>
    <div v-if="rows && rows.length" class="table-wrap">
      <table class="compact">
        <thead>
          <tr><th>#</th><th>Supplier</th><th>Item</th><th class="num">Current → new price</th><th class="num">Change</th><th>From</th><th>Supplier's reason</th><th>Your note (needed to reject)</th><th>Decision</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="String(r.id)">
            <td>{{ r.id }}</td>
            <td>{{ r.vendor_name }}</td>
            <td><b>{{ r.material }}</b><br><span class="muted">{{ r.item_description }}</span></td>
            <td class="num">
              <span class="muted">{{ r.previous_price ? `${r.previous_currency} ${r.previous_price}` : 'none' }}</span><br>
              <b>{{ r.currency }} {{ r.price }}</b><span class="muted"> / {{ r.per }}</span>
            </td>
            <td class="num">
              <span v-if="r.change_pct !== null" :class="Number(r.change_pct) > 0 ? 'up' : 'down'">{{ Number(r.change_pct) > 0 ? '+' : '' }}{{ r.change_pct }}%</span>
              <br><span v-if="r.flagged" class="pill bad" :title="String(r.flag_reason)">flagged</span>
            </td>
            <td class="nowrap">{{ r.effective_date }}</td>
            <td><span class="quote">“{{ r.reason }}”</span><div v-if="r.flagged" class="muted">{{ r.flag_reason }}</div></td>
            <td><label class="sr-only" :for="`reason-${r.id}`">Note for submission {{ r.id }}</label><input :id="`reason-${r.id}`" v-model="reasons[Number(r.id)]" maxlength="500"></td>
            <td class="nowrap">
              <button type="button" :disabled="busy === r.id" @click="decide(Number(r.id), 'approve')">Approve</button>
              <button type="button" class="danger" :disabled="busy === r.id" style="margin-left:6px" @click="decide(Number(r.id), 'reject')">Reject</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
