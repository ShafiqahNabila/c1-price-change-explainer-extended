<script setup lang="ts">
useHead({ title: 'Sign in' })
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const s = useSession()
async function submit() {
  error.value = ''
  busy.value = true
  try {
    await $fetch('/api/auth/login', { method: 'POST', body: { email: email.value, password: password.value } })
    await s.refresh()
    await navigateTo(s.home())
  }
  catch (e: unknown) {
    const err = e as { data?: { statusMessage?: string } }
    error.value = err.data?.statusMessage || 'Sign-in failed. Please try again.'
  }
  finally { busy.value = false }
}
</script>

<template>
  <div class="card" style="max-width: 420px; margin: 40px auto">
    <h1>Sign in</h1>
    <p class="muted">Randicor Epic Sdn Bhd supplier price portal.</p>
    <form novalidate @submit.prevent="submit">
      <label for="email">Email</label>
      <input id="email" v-model="email" type="email" autocomplete="username" required>
      <label for="password">Password</label>
      <input id="password" v-model="password" type="password" autocomplete="current-password" required>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p><button type="submit" :disabled="busy || !email || !password">{{ busy ? 'Signing in…' : 'Sign in' }}</button></p>
    </form>
  </div>
</template>
