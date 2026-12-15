/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useEffect, useMemo, useState, useRef } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../integrations/supabase/types'
import { createSupabaseClient } from '../integrations/supabase/client'
import { useAuth } from './AuthContext'

export type TypedSupabaseClient = SupabaseClient<Database>

const anonClient = createSupabaseClient() as TypedSupabaseClient

const DatabaseContext = createContext<TypedSupabaseClient>(anonClient)

function getSupabaseTokenUrl(): string {
  const apiBase = (import.meta.env.VITE_API_URL?.trim() || '/api').replace(/\/$/, '')
  return `${apiBase}/supabase-token`
}

export const DatabaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth()
  const [resolvedToken, setResolvedToken] = useState<string | null>(null)
  const inflightTokenRef = useRef<Promise<string | null> | null>(null)

  const authUserId = user?.auth0_user_id
  const authOrgId = user?.auth0_org_id
  const canUseAuthedClient = Boolean(isAuthenticated && authUserId)

  useEffect(() => {
    if (!canUseAuthedClient) {
      return
    }

    let cancelled = false

    const loadToken = async () => {
      if (!inflightTokenRef.current) {
        inflightTokenRef.current = (async (): Promise<string | null> => {
          try {
            const res = await fetch(getSupabaseTokenUrl(), {
              credentials: 'include',
              headers: { Accept: 'application/json' },
            })
            if (res.status === 401 || !res.ok) {
              return null
            }
            const body = (await res.json()) as { token?: string }
            return body?.token ?? null
          } catch {
            return null
          } finally {
            inflightTokenRef.current = null
          }
        })()
      }

      const token = await inflightTokenRef.current
      if (!cancelled) {
        setResolvedToken(token)
      }
    }

    void loadToken()

    return () => {
      cancelled = true
    }
  }, [canUseAuthedClient, authUserId, authOrgId])

  const activeToken = canUseAuthedClient ? resolvedToken : null

  const supabaseClient = useMemo<TypedSupabaseClient>(() => {
    if (!canUseAuthedClient || !activeToken) {
      return anonClient
    }
    const tokenValue = activeToken
    return createSupabaseClient(async () => tokenValue) as TypedSupabaseClient
  }, [canUseAuthedClient, activeToken])

  return <DatabaseContext.Provider value={supabaseClient}>{children}</DatabaseContext.Provider>
}

export const useDB = (): TypedSupabaseClient => useContext(DatabaseContext)
