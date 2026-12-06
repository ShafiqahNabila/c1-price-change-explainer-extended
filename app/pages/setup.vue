<script setup lang="ts">
useHead({ title: 'First-time setup' })
const form = reactive({ name: '', email: '', password: '', confirm: '' })
const error = ref('')
const busy = ref(false)
async function submit() {
  error.value = ''
  if (form.password !== form.confirm) { error.value = 'The two passwords are not the same.'; return }
  busy.value = true
  try {
    await $fetch('/api/setup/admin', { method: 'POST', body: { name: form.name, email: form.email, password: form.password, role: 'admin' } })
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
  <div class="card" style="max-width: 520px; margin: 30px auto">
    <h1>First-time setup: create the administrator</h1>
    <p class="muted">There is no default account or password. The administrator then creates the other accounts.</p>
    <form novalidate @submit.prevent="submit">
      <label for="name">Your name</label>
      <input id="name" v-model="form.name" autocomplete="name" required>
      <label for="email">Email</label>
      <input id="email" v-model="form.email" type="email" autocomplete="username" required>
      <label for="pw">Password</label>
      <input id="pw" v-model="form.password" type="password" autocomplete="new-password" aria-describedby="pwhelp" required>
      <p id="pwhelp" class="muted">At least 12 characters, with upper case, lower case and a number.</p>
      <label for="pw2">Repeat the password</label>
      <input id="pw2" v-model="form.confirm" type="password" autocomplete="new-password" required>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p><button type="submit" :disabled="busy">{{ busy ? 'Creating…' : 'Create administrator' }}</button></p>
    </form>
  </div>
</template>
