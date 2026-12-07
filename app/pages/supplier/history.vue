<script setup lang="ts">
useHead({ title: 'My submissions' })
const api = useApi()
const rows = ref<Record<string, string | number | null>[] | null>(null)
const error = ref('')
async function load() {
  try { rows.value = await api('/api/submissions') }
  catch (e) { error.value = (e as Error).message }
}
onMounted(load)
async function withdraw(id: number) {
  try { await api(`/api/submissions/${id}/withdraw`, { method: 'POST' }); await load() }
  catch (e) { error.value = (e as Error).message }
}
</script>

<template>
  <div>
    <h1>My submissions</h1>
    <p class="muted">Everything you submitted is kept; nothing is overwritten.</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="!rows && !error" aria-live="polite">Loading…</p>
    <p v-else-if="rows && !rows.length">You have not submitted any prices yet.</p>
    <div v-else-if="rows" class="table-wrap">
      <table class="compact">
        <thead><tr><th>#</th><th>Item</th><th class="num">Price</th><th>Effective</th><th>Reason</th><th>Status</th><th class="hide-sm">Submitted</th><th /></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="String(r.id)">
            <td>{{ r.id }}</td><td>{{ r.material }} {{ r.item_description }}</td>
            <td class="num">{{ r.currency }} {{ r.price }} / {{ r.per }}</td><td>{{ r.effective_date }}</td><td>{{ r.reason }}</td>
            <td>
              <span class="pill" :class="{ good: r.status === 'approved', bad: r.status === 'rejected', warn: r.status === 'pending' }">{{ r.status }}</span>
              <span v-if="r.decision_reason" class="muted"><br>{{ r.decision_reason }}</span>
            </td>
            <td class="hide-sm">{{ String(r.submitted_at).slice(0, 16).replace('T', ' ') }}</td>
            <td><button v-if="r.status === 'pending'" class="secondary" type="button" @click="withdraw(Number(r.id))">Withdraw</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
