<script setup lang="ts">
useHead({ title: 'Approved prices' })
const api = useApi()
const rows = ref<Record<string, string | number | null>[] | null>(null)
const error = ref('')
const today = new Date().toISOString().slice(0, 10)
onMounted(async () => {
  try { rows.value = await api('/api/submissions', { query: { status: 'approved' } }) }
  catch (e) { error.value = (e as Error).message }
})
</script>

<template>
  <div>
    <h1>Approved prices and the SAP export</h1>
    <div class="card">
      <p>This system cannot write to SAP. Download the approved prices and enter them in SAP (ME12 / MEK1), then re-create the SAP downloads so the next import sees them.</p>
      <p class="actions">
        <a class="btn" href="/api/export/sap" download>Download new approved prices (not exported before)</a>
        <a class="btn secondary" href="/api/export/sap?all=1" download>Download all approved prices</a>
      </p>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="!rows && !error">Loading…</p>
    <p v-else-if="rows && !rows.length">No approved prices yet.</p>
    <div v-else-if="rows" class="table-wrap">
      <table class="compact">
        <thead><tr><th>#</th><th>Supplier</th><th>Item</th><th class="num">Price</th><th>Effective</th><th>Reason</th><th>In effect</th><th class="hide-sm">Exported</th></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="String(r.id)">
            <td>{{ r.id }}</td><td>{{ r.vendor_name }}</td><td>{{ r.material }} {{ r.item_description }}</td>
            <td class="num">{{ r.currency }} {{ r.price }} / {{ r.per }}</td><td>{{ r.effective_date }}</td><td>{{ r.reason }}</td>
            <td><span class="pill" :class="String(r.effective_date) <= today ? 'good' : 'warn'">{{ String(r.effective_date) <= today ? 'yes' : 'from ' + r.effective_date }}</span></td>
            <td class="hide-sm">{{ r.exported_at ? String(r.exported_at).slice(0, 10) : 'not yet' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
