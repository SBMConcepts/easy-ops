/* eslint-disable react-refresh/only-export-components */
/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable react-hooks/purity */
/* eslint-disable react-hooks/refs */
/* eslint-disable react-hooks/preserve-manual-memoization */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useAuth } from './AuthContext'
import { useOrgApi } from '../hooks/useOrgApi'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../integrations/supabase/types'
import { createSupabaseClient, resolveSupabaseConfigResult } from '@/integrations/supabase/client'

export interface SupabaseTokenResponse {
  token?: string | null
  access_token?: string | null
  expires_at?: number | string | null
}

export interface DatabaseContextType {
  supabase: SupabaseClient<Database> | null
  isReady: boolean
  isRefreshingToken: boolean
  error: string | null
  refreshToken: () => Promise<string | null>
  clearSession: () => void
}

const DatabaseContext = createContext<DatabaseContextType | null>(null)

function normalizeExpiresAtMs(expiresAt: number | string | null | undefined): number | null {
  if (expiresAt === null || expiresAt === undefined) return null

  if (typeof expiresAt === 'number') {
    if (!Number.isFinite(expiresAt) || expiresAt <= 0) return null
    // Treat sub-1e12 values as Unix epoch seconds
    return expiresAt < 1_000_000_000_000 ? expiresAt * 1000 : expiresAt
  }

  const numeric = Number(expiresAt)
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric < 1_000_000_000_000 ? numeric * 1000 : numeric
  }

  const parsedDate = Date.parse(expiresAt)
  return Number.isFinite(parsedDate) ? parsedDate : null
}

export const DatabaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading: isAuthLoading, user } = useAuth()
  const { activeOrgId, fetchSupabaseToken } = useOrgApi() as unknown as {
    activeOrgId?: string | null
    fetchSupabaseToken: (orgId?: string | null) => Promise<SupabaseTokenResponse>
  }

  const configResult = useMemo(() => resolveSupabaseConfigResult(), [])
  const missingConfigMessage = configResult.config
    ? null
    : `Missing Supabase environment variable(s): ${configResult.missing.join(', ')}.`

  const [isReady, setIsReady] = useState(false)
  const [isRefreshingToken, setIsRefreshingToken] = useState(false)
  const [error, setError] = useState<string | null>(missingConfigMessage)

  const sessionEpochRef = useRef(0)
  const tokenRef = useRef<string | null>(null)
  const expiresAtMsRef = useRef<number | null>(null)
  const inflightRefreshRef = useRef<{ epoch: number; promise: Promise<string | null> } | null>(null)
  const refreshTimerRef = useRef<number | null>(null)

  const isAuthenticatedRef = useRef<boolean>(isAuthenticated)
  const activeOrgIdRef = useRef<string | null | undefined>(activeOrgId)
  const fetchSupabaseTokenRef = useRef(fetchSupabaseToken)
  const refreshTokenRef = useRef<() => Promise<string | null>>(async () => null)

  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated
    activeOrgIdRef.current = activeOrgId
    fetchSupabaseTokenRef.current = fetchSupabaseToken
  }, [isAuthenticated, activeOrgId, fetchSupabaseToken])

  const supabase = useMemo<SupabaseClient<Database> | null>(() => {
    if (!configResult.config) {
      return null
    }

    const anonKey = configResult.config.publishableKey

    return createSupabaseClient({
      allowAnonFallback: false,
      getToken: async () => {
        // Unauthenticated visitors use the publishable/anon key; authenticated sessions fail closed
        if (!isAuthenticatedRef.current) {
          return anonKey
        }

        const now = Date.now()
        const expiresAt = expiresAtMsRef.current
        const needsRefresh = !tokenRef.current || (expiresAt !== null && expiresAt - now < 15_000)

        if (needsRefresh) {
          const fresh = await refreshTokenRef.current()
          if (fresh) return fresh
        }

        // Return null rather than anon key so RLS denies instead of silently downgrading
        return tokenRef.current
      },
    })
  }, [configResult.config])

  const clearRefreshTimer = useCallback(() => {
    if (refreshTimerRef.current !== null) {
      window.clearTimeout(refreshTimerRef.current)
      refreshTimerRef.current = null
    }
  }, [])

  const clearSession = useCallback(() => {
    sessionEpochRef.current += 1
    clearRefreshTimer()
    inflightRefreshRef.current = null
    tokenRef.current = null
    expiresAtMsRef.current = null
    setIsRefreshingToken(false)
    if (supabase && configResult.config) {
      supabase.realtime.setAuth(configResult.config.publishableKey)
    }
  }, [clearRefreshTimer, configResult.config, supabase])

  const refreshToken = useCallback(async (): Promise<string | null> => {
    if (!supabase || !configResult.config) {
      setError(missingConfigMessage)
      setIsReady(true)
      return null
    }

    if (!isAuthenticatedRef.current) {
      clearSession()
      setError(null)
      setIsReady(true)
      return null
    }

    const epoch = sessionEpochRef.current
    if (inflightRefreshRef.current && inflightRefreshRef.current.epoch === epoch) {
      return inflightRefreshRef.current.promise
    }

    const run = async (): Promise<string | null> => {
      setIsRefreshingToken(true)
      setError(null)

      try {
        const res = await fetchSupabaseTokenRef.current(activeOrgIdRef.current)
        if (sessionEpochRef.current !== epoch) {
          return null
        }

        const nextToken = res?.token ?? res?.access_token ?? null
        if (!nextToken) {
          throw new Error('Backend did not return a Supabase token.')
        }

        tokenRef.current = nextToken
        expiresAtMsRef.current = normalizeExpiresAtMs(res?.expires_at)

        // Keep Realtime subscriptions aligned with the refreshed tenant token
        supabase.realtime.setAuth(nextToken)

        clearRefreshTimer()
        if (expiresAtMsRef.current) {
          const leadTimeMs = 60_000
          const delayMs = Math.max(5_000, expiresAtMsRef.current - Date.now() - leadTimeMs)
          refreshTimerRef.current = window.setTimeout(() => {
            if (sessionEpochRef.current === epoch) {
              void refreshTokenRef.current()
            }
          }, delayMs)
        }

        setIsReady(true)
        return nextToken
      } catch (err) {
        if (sessionEpochRef.current !== epoch) {
          return null
        }
        const message =
          err instanceof Error ? err.message : 'Failed to synchronize database session.'
        setError(message)
        return null
      } finally {
        if (inflightRefreshRef.current?.epoch === epoch) {
          inflightRefreshRef.current = null
        }
        if (sessionEpochRef.current === epoch) {
          setIsRefreshingToken(false)
        }
      }
    }

    const promise = run()
    inflightRefreshRef.current = { epoch, promise }
    return promise
  }, [clearRefreshTimer, clearSession, configResult.config, missingConfigMessage, supabase])

  useEffect(() => {
    refreshTokenRef.current = refreshToken
  }, [refreshToken])

  useEffect(() => {
    if (!supabase) {
      setIsReady(true)
      return
    }

    if (isAuthLoading) return

    if (!isAuthenticated) {
      clearSession()
      setError(null)
      setIsReady(true)
      return
    }

    // Bump epoch and drop stale tenant token when subject or active organization changes
    sessionEpochRef.current += 1
    clearRefreshTimer()
    inflightRefreshRef.current = null
    tokenRef.current = null
    expiresAtMsRef.current = null
    setIsReady(false)
    void refreshTokenRef.current()

    return () => {
      clearRefreshTimer()
    }
  }, [
    clearRefreshTimer,
    clearSession,
    isAuthLoading,
    isAuthenticated,
    supabase,
    user?.auth0_user_id,
    activeOrgId,
  ])

  const value = useMemo<DatabaseContextType>(
    () => ({
      supabase,
      isReady,
      isRefreshingToken,
      error,
      refreshToken,
      clearSession,
    }),
    [supabase, isReady, isRefreshingToken, error, refreshToken, clearSession]
  )

  return <DatabaseContext.Provider value={value}>{children}</DatabaseContext.Provider>
}

export function useDatabase(): DatabaseContextType {
  const ctx = useContext(DatabaseContext)
  if (!ctx) {
    throw new Error('useDatabase must be used within a DatabaseProvider')
  }
  return ctx
}

export function useSupabase(): SupabaseClient<Database> {
  const { supabase } = useDatabase()
  if (!supabase) {
    throw new Error('Supabase client is not configured.')
  }
  return supabase
}

export default DatabaseProvider
