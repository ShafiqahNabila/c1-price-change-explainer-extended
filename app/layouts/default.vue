<script setup lang="ts">
const { user, home } = useSession()
const api = useApi()
const notes = ref<{ id: number, at: string, message: string }[]>([])
const showNotes = ref(false)
const links = computed(() => {
  switch (user.value?.role) {
    case 'supplier': return [{ to: '/supplier', label: 'Submit a price' }, { to: '/supplier/history', label: 'My submissions' }]
    case 'item_manager': return [{ to: '/manager', label: 'Approval queue' }, { to: '/manager/prices', label: 'Approved prices and SAP export' }, { to: '/procurement', label: 'Procurement view' }]
    case 'procurement': return [{ to: '/procurement', label: 'Why did the price change?' }]
    case 'admin': return [{ to: '/admin', label: 'Administration' }, { to: '/procurement', label: 'Procurement view' }]
    default: return []
  }
})
watch(user, async (u) => {
  if (u && import.meta.client) notes.value = await api<typeof notes.value>('/api/notifications').catch(() => [])
}, { immediate: true })
async function signOut() {
  await api('/api/auth/logout', { method: 'POST' }).catch(() => null)
  await useSession().refresh()
  await navigateTo('/login')
}
</script>

<template>
  <div>
    <a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <NuxtLink :to="home()" class="brand">Supplier price portal</NuxtLink>
      <nav v-if="user" aria-label="Main">
        <NuxtLink v-for="l in links" :key="l.to" :to="l.to" :aria-current="$route.path === l.to ? 'page' : undefined">{{ l.label }}</NuxtLink>
      </nav>
      <span class="spacer" />
      <template v-if="user">
        <button class="link" type="button" :aria-expanded="showNotes" @click="showNotes = !showNotes">Notifications ({{ notes.length }})</button>
        <span class="who">{{ user.name }}<span v-if="user.vendor_name"> · {{ user.vendor_name }}</span></span>
        <button class="link" type="button" @click="signOut">Sign out</button>
      </template>
    </header>
    <section v-if="showNotes" class="notes card" aria-label="Notifications">
      <p v-if="!notes.length">No notifications.</p>
      <ul><li v-for="n in notes" :key="n.id"><time>{{ n.at.slice(0, 16).replace('T', ' ') }}</time> {{ n.message }}</li></ul>
      <p class="muted">Email is simulated: notifications are shown here.</p>
    </section>
    <main id="main">
      <slot />
    </main>
  </div>
</template>
