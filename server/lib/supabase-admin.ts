// Server-side Supabase client with the service-role key — bypasses RLS.
// Use ONLY for trusted server-side operations (admin provisioning, etc.).
// Never import this from client/`src` code; the service-role key must never
// reach the browser. Mirrors the lazy-init pattern used elsewhere in server/lib.
import { createClient } from '@supabase/supabase-js'

import type { Database } from '../types/supabase.js'

function createSupabaseAdminClient() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const serviceRoleKey = process.env.VITE_SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    const missing = [
      ...(!supabaseUrl ? ['VITE_SUPABASE_URL'] : []),
      ...(!serviceRoleKey ? ['VITE_SUPABASE_SERVICE_ROLE_KEY'] : []),
    ]
    throw new Error(`Missing Supabase environment variable(s): ${missing.join(', ')}.`)
  }

  return createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })
}

let _supabaseAdmin: ReturnType<typeof createSupabaseAdminClient> | undefined

function getAdminClient() {
  if (!_supabaseAdmin) {
    _supabaseAdmin = createSupabaseAdminClient()
  }
  return _supabaseAdmin
}

// Lazily instantiated so a missing env var only throws when the admin client is
// actually used, not at module import time. Import like:
//   import { supabaseAdmin } from '../lib/supabase-admin.js'
export const supabaseAdmin = new Proxy({} as ReturnType<typeof createSupabaseAdminClient>, {
  get(_, prop, receiver) {
    const client = getAdminClient()
    const value = Reflect.get(client, prop, receiver)
    return typeof value === 'function' ? value.bind(client) : value
  },
})
