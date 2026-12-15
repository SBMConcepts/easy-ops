import { createClient } from '@supabase/supabase-js'
import type { Database } from './types'

type TokenProvider = () => Promise<string | null>

function resolveSupabaseConfig(): { url: string; publishableKey: string } {
  const metaEnv = typeof import.meta !== 'undefined' ? import.meta.env : undefined
  const processEnv = typeof process !== 'undefined' ? process.env : undefined

  const url = (
    metaEnv?.VITE_SUPABASE_URL ||
    metaEnv?.SUPABASE_URL ||
    processEnv?.SUPABASE_URL ||
    processEnv?.VITE_SUPABASE_URL ||
    ''
  ).trim()

  const publishableKey = (
    metaEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
    metaEnv?.SUPABASE_PUBLISHABLE_KEY ||
    processEnv?.SUPABASE_PUBLISHABLE_KEY ||
    processEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim()

  if (!url || !publishableKey) {
    const missing = [
      ...(!url ? ['SUPABASE_URL or VITE_SUPABASE_URL'] : []),
      ...(!publishableKey ? ['SUPABASE_PUBLISHABLE_KEY or VITE_SUPABASE_PUBLISHABLE_KEY'] : []),
    ]
    const message = `Missing Supabase environment variable(s): ${missing.join(', ')}.`
    console.error(`[Supabase] ${message}`)
    throw new Error(message)
  }

  return { url, publishableKey }
}

export function createSupabaseClient(getToken?: TokenProvider) {
  const { url, publishableKey } = resolveSupabaseConfig()

  return createClient<Database>(url, publishableKey, {
    ...(getToken
      ? {
          accessToken: async () => (await getToken()) ?? publishableKey,
        }
      : {}),
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}

let _supabasePublic: ReturnType<typeof createSupabaseClient> | undefined

export const supabasePublic = new Proxy({} as ReturnType<typeof createSupabaseClient>, {
  get(_target, prop) {
    if (!_supabasePublic) _supabasePublic = createSupabaseClient()
    const value = Reflect.get(_supabasePublic, prop, _supabasePublic)
    return typeof value === 'function' ? value.bind(_supabasePublic) : value
  },
})
