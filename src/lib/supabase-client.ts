import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../integrations/supabase/types'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export type TokenProvider = () => string | null | undefined | Promise<string | null | undefined>

export interface CreateScopedClientOptions {
  /** Throw on empty/missing token (default: true for strict fail-closed callers). */
  throwOnMissingToken?: boolean
  /** Optional Realtime auth sync hook when rotating short-lived tokens. */
  syncRealtimeAuth?: boolean
}

/**
 * Creates an RLS-scoped Supabase client backed by a short-lived JWT
 * minted by /api/auth/supabase-token (containing auth0_org_id and auth0_user_id).
 */
export function createScopedSupabaseClient(
  tokenOrProvider: string | TokenProvider,
  options: CreateScopedClientOptions = {}
): SupabaseClient<Database> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error(
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY for scoped Supabase client.'
    )
  }

  const throwOnMissingToken = options.throwOnMissingToken ?? true
  const syncRealtimeAuth = options.syncRealtimeAuth ?? false

  const getToken: TokenProvider =
    typeof tokenOrProvider === 'function' ? tokenOrProvider : () => tokenOrProvider

  const client = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    accessToken: async () => {
      const token = (await getToken())?.trim() ?? ''
      if (!token) {
        if (throwOnMissingToken) {
          throw new Error('Missing Supabase JWT for scoped client request.')
        }
        return ''
      }
      if (syncRealtimeAuth) {
        client.realtime.setAuth(token)
      }
      return token
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })

  return client
}
