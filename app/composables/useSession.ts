export interface SessionUser { id: number, email: string, name: string, role: 'supplier' | 'item_manager' | 'procurement' | 'admin', vendor_id: string | null, vendor_name?: string | null }

export function useSession() {
  const user = useState<SessionUser | null>('user', () => null)
  const csrf = useState<string | null>('csrf', () => null)
  const needsSetup = useState<boolean>('needsSetup', () => false)
  const loaded = useState<boolean>('sessionLoaded', () => false)

  async function refresh() {
    const headers = import.meta.server ? useRequestHeaders(['cookie']) : undefined
    const r = await $fetch<{ user: SessionUser | null, csrf: string | null, needsSetup: boolean }>('/api/auth/me', { headers })
    user.value = r.user
    csrf.value = r.csrf
    needsSetup.value = r.needsSetup
    loaded.value = true
  }

  function home(): string {
    switch (user.value?.role) {
      case 'supplier': return '/supplier'
      case 'item_manager': return '/manager'
      case 'procurement': return '/procurement'
      case 'admin': return '/admin'
      default: return '/login'
    }
  }

  return { user, csrf, needsSetup, loaded, refresh, home }
}

/** $fetch with the CSRF header and plain-language errors. */
export function useApi() {
  const { csrf } = useSession()
  return async function api<T>(url: string, opts: { method?: 'GET' | 'POST' | 'PATCH', body?: Record<string, unknown>, query?: Record<string, string> } = {}): Promise<T> {
    try {
      return await $fetch<T>(url, { method: opts.method || 'GET', body: opts.body, query: opts.query, headers: csrf.value ? { 'x-csrf-token': csrf.value } : {} })
    }
    catch (e: unknown) {
      const err = e as { data?: { statusMessage?: string, message?: string }, statusMessage?: string, statusCode?: number }
      if (err.statusCode === 401 && import.meta.client) await navigateTo('/login')
      throw new Error(err.data?.statusMessage || err.data?.message || err.statusMessage || 'Something went wrong. Please try again.', { cause: e })
    }
  }
}

export function money(v: string | number | null | undefined, dp = 4) {
  if (v === null || v === undefined || v === '') return '–'
  const n = Number(v)
  return Number.isFinite(n) ? n.toFixed(dp) : String(v)
}

export function signed(v: string | number | null | undefined, dp = 4) {
  if (v === null || v === undefined || v === '') return '–'
  const n = Number(v)
  return `${n > 0 ? '+' : ''}${n.toFixed(dp)}`
}
