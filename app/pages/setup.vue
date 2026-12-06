<script setup lang="ts">
useHead({ title: 'First-time setup' })
const status = ref<{ installed: boolean, local: boolean, keySet: boolean, model: string, keyHint: string | null } | null>(null)
const form = reactive({ name: '', email: '', password: '', confirm: '', key: '', model: '', exportDir: '', companyDir: '', sample: false })
const keyMsg = ref('')
const keyOk = ref(false)
const folderMsg = ref('')
const folderOk = ref(false)
const error = ref('')
const busy = ref(false)
onMounted(async () => {
  status.value = await $fetch('/api/setup/status')
  form.model = status.value?.model || 'gpt-5-mini'
  keyOk.value = !!status.value?.keySet
})
async function testKey() {
  keyMsg.value = 'Testing…'
  try {
    const r = await $fetch<{ ok: boolean, message: string }>('/api/setup/test-key', { method: 'POST', body: { key: form.key, model: form.model } })
    keyOk.value = r.ok
    keyMsg.value = (r.ok ? '✓ ' : '✗ ') + r.message
  }
  catch (e: unknown) { keyOk.value = false; keyMsg.value = '✗ ' + ((e as { data?: { statusMessage?: string } }).data?.statusMessage || 'Test failed.') }
}
async function checkFolders(sample: boolean) {
  form.sample = sample
  const r = await $fetch<{ ok: boolean, message: string }>('/api/setup/check-folders', { method: 'POST', body: { exportDir: form.exportDir, companyDir: form.companyDir, sample } })
  folderOk.value = r.ok
  folderMsg.value = (r.ok ? '✓ ' : '✗ ') + r.message + (sample ? ' (built-in sample data)' : '')
}
const ready = computed(() => !status.value?.installed || (keyOk.value && folderOk.value))
async function submit() {
  error.value = ''
  if (form.password !== form.confirm) { error.value = 'The two passwords are not the same.'; return }
  busy.value = true
  try {
    await $fetch('/api/setup/admin', { method: 'POST', body: { name: form.name, email: form.email, password: form.password, role: 'admin', key: form.key || undefined, model: form.model, exportDir: form.exportDir, companyDir: form.companyDir, sample: form.sample } })
    await useSession().refresh()
    await navigateTo('/login')
  }
  catch (e: unknown) {
    error.value = (e as { data?: { statusMessage?: string } }).data?.statusMessage || 'Setup failed.'
  }
  finally { busy.value = false }
}
</script>

<template>
  <div style="max-width: 640px; margin: 20px auto">
    <h1>First-time setup</h1>
    <p class="muted">Settings are saved on this computer only. There is no default account or password.</p>
    <form novalidate @submit.prevent="submit">
      <div v-if="status?.installed" class="card">
        <h2 style="margin-top:0">1. Your OpenAI key</h2>
        <p class="muted">The key is yours and OpenAI charges your account (well under one US cent per explanation). Get one at
          <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener">platform.openai.com/api-keys</a>.</p>
        <label for="key">API key<span v-if="status.keyHint" class="muted"> (saved: {{ status.keyHint }})</span></label>
        <div class="actions"><input id="key" v-model="form.key" type="password" autocomplete="off" style="flex:1" @input="keyOk = false"><button type="button" class="secondary" @click="testKey">Test key</button></div>
        <p role="status" aria-live="polite">{{ keyMsg }}</p>
        <details><summary>Advanced</summary><label for="model">Model</label><input id="model" v-model="form.model"></details>
        <h2>2. Where are the legacy files?</h2>
        <label for="exp">Folder with the SAP export files (SAP_EXPORT_COSTED_BOM.csv and others)</label>
        <input id="exp" v-model="form.exportDir" placeholder="C:\legacy\exports" @input="folderOk = false">
        <label for="com">Folder with the company's Excel files (price_lists and Old Product Bom)</label>
        <input id="com" v-model="form.companyDir" placeholder="C:\legacy\company_files" @input="folderOk = false">
        <p class="actions"><button type="button" class="secondary" @click="checkFolders(false)">Check folders</button><button type="button" class="secondary" @click="checkFolders(true)">Use sample data</button></p>
        <p role="status" aria-live="polite">{{ folderMsg }}</p>
      </div>
      <div class="card">
        <h2 style="margin-top:0">{{ status?.installed ? '3. ' : '' }}Create the administrator</h2>
        <label for="name">Your name</label>
        <input id="name" v-model="form.name" autocomplete="name" required>
        <label for="email">Email</label>
        <input id="email" v-model="form.email" type="email" autocomplete="username" required>
        <label for="pw">Password</label>
        <input id="pw" v-model="form.password" type="password" autocomplete="new-password" aria-describedby="pwhelp" required>
        <p id="pwhelp" class="muted">At least 12 characters, with upper case, lower case and a number.</p>
        <label for="pw2">Repeat the password</label>
        <input id="pw2" v-model="form.confirm" type="password" autocomplete="new-password" required>
      </div>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p><button type="submit" :disabled="busy || !ready">{{ busy ? 'Saving…' : status?.installed ? 'Save and start' : 'Create administrator' }}</button></p>
    </form>
  </div>
</template>
