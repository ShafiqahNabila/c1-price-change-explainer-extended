export default defineNuxtRouteMiddleware(async (to) => {
  const s = useSession()
  if (!s.loaded.value || import.meta.server) await s.refresh()
  if (s.needsSetup.value) return to.path === '/setup' ? undefined : navigateTo('/setup')
  if (to.path === '/setup') return navigateTo(s.user.value ? s.home() : '/login')
  if (!s.user.value) return to.path === '/login' ? undefined : navigateTo('/login')
  if (to.path === '/login' || to.path === '/') return navigateTo(s.home())
  const area = to.path.split('/')[1]
  const allowed: Record<string, string[]> = { supplier: ['supplier'], manager: ['item_manager'], procurement: ['procurement', 'item_manager', 'admin'], admin: ['admin'] }
  if (area && allowed[area] && !allowed[area]!.includes(s.user.value.role)) return navigateTo(s.home())
})
