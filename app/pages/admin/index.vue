<script setup lang="ts">
useHead({ title: 'Administration' })
const api = useApi()
type Row = Record<string, string | number | null>
const users = ref<Row[]>([])
const vendors = ref<{ vendor_id: string, name: string }[]>([])
const imp = ref<{ run: Row | null, issues: Row[], verification: { product: string, ok: boolean, recostTotal: string, sapTotal: string }[] } | null>(null)
const auditRows = ref<Row[]>([])
const form = reactive({ name: '', email: '', role: 'supplier', vendorId: '', password: '' })
const error = ref('')
const message = ref('')
const busy = ref(false)
async function load() {
  try {
    [users.value, vendors.value, imp.value, auditRows.value] = await Promise.all([
      api<Row[]>('/api/admin/users'), api<{ vendor_id: string, name: string }[]>('/api/admin/vendors'),
      api<NonNullable<typeof imp.value>>('/api/admin/import'), api<Row[]>('/api/admin/audit', { query: { limit: '100' } }),
    ])
  }
  catch (e) { error.value = (e as Error).message }
}
onMounted(load)
async function create() {
  error.value = ''
  message.value = ''
  busy.value = true
  try {
    await api('/api/admin/users', { method: 'POST', body: { ...form, vendorId: form.role === 'supplier' ? form.vendorId : null } })
    message.value = `Account ${form.email} created.`
    Object.assign(form, { name: '', email: '', password: '', vendorId: '' })
    await load()
  }
  catch (e) { error.value = (e as Error).message }
  finally { busy.value = false }
}
async function toggle(u: Row) {
  error.value = ''
  try { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { disabled: !u.disabled } }); await load() }
  catch (e) { error.value = (e as Error).message }
}
async function reimport() {
  busy.value = true
  try { const r = await api<{ status: string, issues: number }>('/api/admin/import', { method: 'POST' }); message.value = `Import ${r.status}, ${r.issues} issue(s).`; await load() }
  catch (e) { error.value = (e as Error).message }
  finally { busy.value = false }
}
</script>

<template>
  <div>
    <h1>Administration</h1>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="message" class="ok" role="status">{{ message }}</p>

    <h2>Create an account</h2>
    <form class="card" novalidate @submit.prevent="create">
      <div class="grid">
        <div><label for="n">Name</label><input id="n" v-model="form.name" autocomplete="off"></div>
        <div><label for="e">Email</label><input id="e" v-model="form.email" type="email" autocomplete="off"></div>
        <div>
          <label for="r">Role</label>
          <select id="r" v-model="form.role"><option value="supplier">Supplier</option><option value="item_manager">Item manager</option><option value="procurement">Procurement</option><option value="admin">Administrator</option></select>
        </div>
        <div v-if="form.role === 'supplier'">
          <label for="v">Supplier (from SAP)</label>
          <select id="v" v-model="form.vendorId"><option value="">Choose…</option><option v-for="v in vendors" :key="v.vendor_id" :value="v.vendor_id">{{ v.name }}</option></select>
        </div>
        <div><label for="p">First password</label><input id="p" v-model="form.password" type="password" autocomplete="new-password" aria-describedby="phelp"><p id="phelp" class="muted">12+ characters, upper and lower case and a number. Give it to the person privately.</p></div>
      </div>
      <p><button type="submit" :disabled="busy">Create account</button></p>
    </form>

    <h2>Accounts</h2>
    <div class="table-wrap">
      <table class="compact">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Supplier</th><th>Status</th><th /></tr></thead>
        <tbody>
          <tr v-for="u in users" :key="String(u.id)">
            <td>{{ u.name }}</td><td>{{ u.email }}</td><td>{{ String(u.role).replace('_', ' ') }}</td><td>{{ u.vendor_name || '' }}</td>
            <td><span class="pill" :class="u.disabled ? 'bad' : 'good'">{{ u.disabled ? 'disabled' : 'active' }}</span><span v-if="u.locked_until" class="pill warn">locked until {{ String(u.locked_until).slice(11, 16) }}</span></td>
            <td><button type="button" class="secondary" @click="toggle(u)">{{ u.disabled ? 'Enable' : 'Disable' }}</button></td>
          </tr>
        </tbody>
      </table>
    </div>

    <h2>Legacy import (read only from the SAP export and company files)</h2>
    <div v-if="imp" class="card">
      <p>Last run: {{ imp.run ? `${imp.run.status} at ${String(imp.run.finished_at).slice(0, 16).replace('T', ' ')}` : 'never' }}. <button type="button" class="secondary" :disabled="busy" @click="reimport">Run the import again</button></p>
      <p>Costing check: {{ imp.verification.filter(v => v.ok).length }} of {{ imp.verification.length }} products re-cost exactly to SAP's costed BOM.</p>
      <details><summary>{{ imp.issues.length }} flagged record(s): suppliers or items SAP does not know, unreadable files</summary>
        <ul><li v-for="(i, n) in imp.issues" :key="n">{{ String(i.kind).replaceAll('_', ' ') }}: {{ i.detail }} <span class="muted">{{ i.source }}</span></li></ul>
      </details>
    </div>

    <h2>Audit trail (latest 100, read only)</h2>
    <div class="table-wrap">
      <table class="compact">
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>What</th><th class="hide-sm">Old → new</th><th>Reason</th></tr></thead>
        <tbody>
          <tr v-for="a in auditRows" :key="String(a.id)">
            <td>{{ String(a.at).slice(0, 19).replace('T', ' ') }}</td><td>{{ a.actor_email }}</td><td>{{ a.action }}</td><td>{{ a.entity }} {{ a.entity_id }}</td>
            <td class="hide-sm muted">{{ a.old_value }} → {{ a.new_value }}</td><td>{{ a.reason }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
