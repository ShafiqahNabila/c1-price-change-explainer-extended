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
    <div v-for="r in rows || []" :key="String(r.id)" class="card">
      <div class="actions">
        <b>#{{ r.id }} · {{ r.vendor_name }}</b><span>item {{ r.material }} {{ r.item_description }}</span>
        <span v-if="r.flagged" class="pill bad">flagged: {{ r.flag_reason }}</span>
      </div>
      <p>
        {{ r.previous_price ? `${r.previous_currency} ${r.previous_price} / ${r.previous_per}` : 'no current price' }} →
        <b>{{ r.currency }} {{ r.price }} / {{ r.per }}</b>
        <span v-if="r.change_pct !== null" :class="Number(r.change_pct) > 0 ? 'up' : 'down'"> ({{ Number(r.change_pct) > 0 ? '+' : '' }}{{ r.change_pct }}%)</span>
        from {{ r.effective_date }}
      </p>
      <p><b>Supplier's reason:</b> “{{ r.reason }}”</p>
      <label :for="`reason-${r.id}`">Your note (required to reject)</label>
      <input :id="`reason-${r.id}`" v-model="reasons[Number(r.id)]" maxlength="500">
      <p class="actions">
        <button type="button" :disabled="busy === r.id" @click="decide(Number(r.id), 'approve')">Approve</button>
        <button type="button" class="danger" :disabled="busy === r.id" @click="decide(Number(r.id), 'reject')">Reject</button>
      </p>
    </div>
  </div>
</template>
