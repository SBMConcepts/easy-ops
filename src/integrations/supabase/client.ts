import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './types'

export type TokenProvider = () => Promise<string | null>

export interface SupabaseConfig {
  url: string
  publishableKey: string
}

export interface SupabaseConfigResult {
  config: SupabaseConfig | null
  missing: string[]
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

export function resolveSupabaseConfigResult(): SupabaseConfigResult {
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta.env as Record<string, string | undefined> | undefined)
      : undefined
  const processEnv =
    typeof process !== 'undefined'
      ? (process.env as Record<string, string | undefined> | undefined)
      : undefined

  // Only accept HTTP(S) Supabase project URLs (never Postgres connection strings)
  const rawUrl = (
    metaEnv?.VITE_SUPABASE_URL ||
    metaEnv?.SUPABASE_URL ||
    processEnv?.SUPABASE_URL ||
    ''
  ).trim()

  const publishableKey = (
    metaEnv?.VITE_SUPABASE_ANON_KEY ||
    metaEnv?.SUPABASE_PUBLISHABLE_KEY ||
    processEnv?.SUPABASE_PUBLISHABLE_KEY ||
    processEnv?.SUPABASE_ANON_KEY ||
    ''
  ).trim()

  const url = isHttpUrl(rawUrl) ? rawUrl.replace(/\/+$/, '') : ''
  const missing: string[] = []

  if (!url) missing.push('VITE_SUPABASE_URL (or SUPABASE_URL)')
  if (!publishableKey) missing.push('VITE_SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY)')

  if (missing.length > 0) {
    return { config: null, missing }
  }

  return { config: { url, publishableKey }, missing: [] }
}

export function resolveSupabaseConfig(): SupabaseConfig {
  const { config, missing } = resolveSupabaseConfigResult()
  if (!config) {
    const message = `Missing Supabase environment variable(s): ${missing.join(', ')}.`
    console.error(`[Supabase] ${message}`)
    throw new Error(message)
  }
  return config
}

export interface CreateSupabaseClientOptions {
  /** Called for authenticated requests; should return `null` (not anon key) on failure so RLS denies. */
  getToken?: TokenProvider
  /** When true, falls back to the publishable/anon key if `getToken()` returns `null`. */
  allowAnonFallback?: boolean
}

export function createSupabaseClient(
  getTokenOrOptions?: TokenProvider | CreateSupabaseClientOptions
): SupabaseClient<Database> {
  const options: CreateSupabaseClientOptions =
    typeof getTokenOrOptions === 'function'
      ? { getToken: getTokenOrOptions, allowAnonFallback: false }
      : (getTokenOrOptions ?? {})

  const { url, publishableKey } = resolveSupabaseConfig()
  const { getToken, allowAnonFallback = false } = options

  return createClient<Database>(url, publishableKey, {
    ...(getToken
      ? {
          accessToken: async () => {
            const token = await getToken()
            if (token) return token
            return allowAnonFallback ? publishableKey : null
          },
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

let _supabasePublic: SupabaseClient<Database> | null = null

export function getSupabasePublicClient(): SupabaseClient<Database> | null {
  const { config } = resolveSupabaseConfigResult()
  if (!config) return null
  if (!_supabasePublic) {
    _supabasePublic = createClient<Database>(config.url, config.publishableKey, {
      auth: {
        storage: undefined,
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  }
  return _supabasePublic
}

export const supabasePublic: SupabaseClient<Database> = new Proxy({} as SupabaseClient<Database>, {
  get(_target, prop) {
    const client = getSupabasePublicClient() ?? createSupabaseClient()
    const value = Reflect.get(client, prop, client)
    return typeof value === 'function' ? value.bind(client) : value
  },
})
