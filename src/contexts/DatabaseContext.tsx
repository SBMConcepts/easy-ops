/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from './AuthContext'
import { useOrgApi, type SupabaseTokenResponse } from '../hooks/useOrgApi'
import { createSupabaseClient, resolveSupabaseConfigResult } from '../integrations/supabase/client'
import type { Database } from '../integrations/supabase/types'

export interface DatabaseContextType {
  supabase: SupabaseClient<Database> | null
  isReady: boolean
  isRefreshingToken: boolean
  error: string | null
  refreshToken: () => Promise<string | null>
  clearSession: () => void
}

const DatabaseContext = createContext<DatabaseContextType | null>(null)

function normalizeExpiresAtMs(expiresAt?: number): number | null {
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return null
  // Treat values below 1e12 as seconds; otherwise milliseconds
  return expiresAt < 1e12 ? expiresAt * 1000 : expiresAt
}

export const DatabaseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, isLoading: isAuthLoading, user } = useAuth()
  const { activeOrgId, fetchSupabaseToken } = useOrgApi() as {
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

  const tokenRef = useRef<string | null>(null)
  const expiresAtMsRef = useRef<number | null>(null)
  const inflightRefreshRef = useRef<Promise<string | null> | null>(null)
  const refreshTimerRef = useRef<number | null>(null)

  const isAuthenticatedRef = useRef<boolean>(isAuthenticated)
  const activeOrgIdRef = useRef<string | null | undefined>(activeOrgId)
  const refreshTokenRef = useRef<() => Promise<string | null>>(async () => null)

  const supabase = useMemo<SupabaseClient<Database> | null>(() => {
    if (!configResult.config) {
      return null
    }

    const anonKey = configResult.config.publishableKey

    return createSupabaseClient({
      allowAnonFallback: false,
      getToken: async () => {
        // Unauthenticated visitors use the anon/publishable key; authenticated sessions must not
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
    clearRefreshTimer()
    inflightRefreshRef.current = null
    tokenRef.current = null
    expiresAtMsRef.current = null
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

    if (inflightRefreshRef.current) {
      return inflightRefreshRef.current
    }

    const run = async (): Promise<string | null> => {
      setIsRefreshingToken(true)
      setError(null)
      try {
        const res = await fetchSupabaseToken(activeOrgIdRef.current)
        if (!res?.token) {
          throw new Error('Backend did not return a Supabase token.')
        }

        tokenRef.current = res.token
        expiresAtMsRef.current = normalizeExpiresAtMs(res.expires_at)

        // Keep Realtime subscriptions aligned with the refreshed tenant token
        supabase.realtime.setAuth(res.token)

        clearRefreshTimer()
        if (expiresAtMsRef.current) {
          const leadTimeMs = 60_000
          const delayMs = Math.max(5_000, expiresAtMsRef.current - Date.now() - leadTimeMs)
          refreshTimerRef.current = window.setTimeout(() => {
            void refreshTokenRef.current()
          }, delayMs)
        }

        setIsReady(true)
        return res.token
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to synchronize database session.'
        setError(message)
        return null
      } finally {
        setIsRefreshingToken(false)
        inflightRefreshRef.current = null
      }
    }

    const promise = run()
    inflightRefreshRef.current = promise
    return promise
  }, [
    clearRefreshTimer,
    clearSession,
    configResult.config,
    fetchSupabaseToken,
    missingConfigMessage,
    supabase,
  ])

  // Keep refs synchronized so accessToken and scheduled timers never use stale closures
  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated
    activeOrgIdRef.current = activeOrgId
    refreshTokenRef.current = refreshToken
  }, [isAuthenticated, activeOrgId, refreshToken])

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

    // Drop stale tenant token when subject or active organization changes
    tokenRef.current = null
    expiresAtMsRef.current = null
    setIsReady(false)
    void refreshToken()

    return () => {
      clearRefreshTimer()
    }
  }, [
    clearRefreshTimer,
    clearSession,
    isAuthLoading,
    isAuthenticated,
    refreshToken,
    supabase,
    user?.sub,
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
    throw new Error('useDatabase must be used within a DatabaseProvider.')
  }
  return ctx
}

export default DatabaseContext
