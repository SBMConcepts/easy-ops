import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export type TokenProvider = () => string | Promise<string>

/**
 * Creates an RLS-scoped Supabase client backed by a dynamic/short-lived JWT
 * minted by /api/auth/supabase-token (containing auth0_org_id and auth0_user_id).
 */
export function createScopedSupabaseClient(
  tokenOrProvider: string | TokenProvider
): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error(
      'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY for scoped Supabase client.'
    )
  }

  const getToken: TokenProvider =
    typeof tokenOrProvider === 'function' ? tokenOrProvider : () => tokenOrProvider

  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    accessToken: async () => {
      const token = await getToken()
      if (!token) {
        throw new Error('Missing Supabase JWT for scoped client request.')
      }
      return token
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  })
}
