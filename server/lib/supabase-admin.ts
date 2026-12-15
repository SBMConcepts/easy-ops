// Server-side Supabase client with the service-role key — bypasses RLS.
// Use ONLY for trusted server-side operations (admin provisioning, etc.).
// Never import this from client/`src` code; the service-role key must never
// reach the browser. Mirrors the lazy-init pattern used elsewhere in server/lib.
import { createClient } from '@supabase/supabase-js'

import type { Database } from '../types/supabase.js'

function createSupabaseAdminClient() {
  const SUPABASE_DATABASE_URL = process.env.SUPABASE_DATABASE_URL
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY

  if (!SUPABASE_DATABASE_URL || !SUPABASE_ANON_KEY) {
    const missing = [
      ...(!SUPABASE_DATABASE_URL ? ['SUPABASE_DATABASE_URL'] : []),
      ...(!SUPABASE_ANON_KEY ? ['SUPABASE_ANON_KEY '] : []),
    ]
    throw new Error(`Missing Supabase environment variable(s): ${missing.join(', ')}.`)
  }

  return createClient<Database>(SUPABASE_DATABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

let _supabaseAdmin: ReturnType<typeof createSupabaseAdminClient> | undefined

// Lazily instantiated so a missing env var only throws when the admin client is
// actually used, not at module import time. Import like:
//   import { supabaseAdmin } from '../lib/supabase-admin.js'
export const supabaseAdmin = new Proxy({} as ReturnType<typeof createSupabaseAdminClient>, {
  get(_, prop, receiver) {
    if (!_supabaseAdmin) _supabaseAdmin = createSupabaseAdminClient()
    return Reflect.get(_supabaseAdmin, prop, receiver)
  },
})
