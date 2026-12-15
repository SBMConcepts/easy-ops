import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../integrations/supabase/types'
import { createSupabaseClient } from '../integrations/supabase/client'
import { useAuth } from './AuthContext'

export type TypedSupabaseClient = SupabaseClient<Database>

const anonClient = createSupabaseClient() as TypedSupabaseClient

const DatabaseContext = createContext<TypedSupabaseClient>(anonClient)

const SUPABASE_TOKEN_URL = `${(import.meta.env.AUTH0_AUDIENCE ?? '/api').replace(/\/$/, '')}/supabase-token`

export const DatabaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth()
  const [authenticatedClient, setAuthenticatedClient] = useState<TypedSupabaseClient | null>(null)

  const getToken = useCallback(async (): Promise<string | null> => {
    try {
      const res = await fetch(SUPABASE_TOKEN_URL, { credentials: 'include' })
      if (!res.ok) return null
      const body = (await res.json()) as { token?: string }
      return body?.token ?? null
    } catch {
      return null
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    if (!isAuthenticated || !user?.auth0_user_id) {
      setAuthenticatedClient(null)
      return
    }

    void (async () => {
      const token = await getToken()
      if (cancelled || !token) return
      setAuthenticatedClient(createSupabaseClient(getToken) as TypedSupabaseClient)
    })()

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, user?.auth0_user_id, user?.auth0_org_id, getToken])

  const supabaseClient = authenticatedClient ?? anonClient

  return <DatabaseContext.Provider value={supabaseClient}>{children}</DatabaseContext.Provider>
}

export const useDB = (): TypedSupabaseClient => useContext(DatabaseContext)
