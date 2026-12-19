/* eslint-disable react-refresh/only-export-components */
/* eslint-disable react-hooks/set-state-in-effect */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

export type OrgRole = 'owner' | 'admin' | 'manager' | 'member'

export interface AuthUser {
  id: string
  auth0_user_id: string
  email: string
  name: string
  role: OrgRole
  auth0_org_id: string
}

export interface AuthOrganization {
  id: string
  auth0_org_id: string
  name: string
  status: string
  plan?: string
}

export interface LoginOptions {
  returnTo?: string
  screenHint?: 'signup' | 'login'
  organization?: string
}

export interface LogoutOptions {
  returnTo?: string
}

interface SessionResponse {
  authenticated: boolean
  user?: AuthUser
  organization?: AuthOrganization
  permissions?: string[]
}

export interface AuthContextValue {
  user: AuthUser | null
  organization: AuthOrganization | null
  permissions: readonly string[]
  isAuthenticated: boolean
  isLoading: boolean
  error: string | null
  login: (options?: string | LoginOptions) => Promise<void>
  logout: (options?: LogoutOptions) => Promise<void>
  refreshSession: () => Promise<void>
  hasPermission: (permission: string) => boolean
}

const DEFAULT_RETURN_TO = '/app'

function sanitizeReturnTo(urlParam: string | undefined): string {
  if (!urlParam) return DEFAULT_RETURN_TO
  const trimmed = urlParam.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return DEFAULT_RETURN_TO
  }
  try {
    const baseOrigin =
      typeof window !== 'undefined' ? window.location.origin : 'https://app.easyops.co.za'
    const parsed = new URL(trimmed, baseOrigin)
    if (parsed.origin !== baseOrigin) {
      return DEFAULT_RETURN_TO
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || DEFAULT_RETURN_TO
  } catch {
    return DEFAULT_RETURN_TO
  }
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [organization, setOrganization] = useState<AuthOrganization | null>(null)
  const [permissions, setPermissions] = useState<readonly string[]>([])
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const mountedRef = useRef(true)

  const refreshSession = useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      const response = await fetch('/api/session', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
        },
      })

      if (!response.ok) {
        if (response.status === 401) {
          if (!mountedRef.current) return
          setUser(null)
          setOrganization(null)
          setPermissions([])
          setIsAuthenticated(false)
          return
        }
        throw new Error(`Session check failed with status ${response.status}`)
      }

      const data = (await response.json()) as SessionResponse
      if (!mountedRef.current) return

      if (data.authenticated && data.user) {
        setUser(data.user)
        setOrganization(data.organization ?? null)
        setPermissions(Array.isArray(data.permissions) ? data.permissions : [])
        setIsAuthenticated(true)
      } else {
        setUser(null)
        setOrganization(null)
        setPermissions([])
        setIsAuthenticated(false)
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return
      console.error('[AuthContext] Failed to load session:', err)
      setUser(null)
      setOrganization(null)
      setPermissions([])
      setIsAuthenticated(false)
      setError(err instanceof Error ? err.message : 'Unable to verify session.')
    } finally {
      if (mountedRef.current) {
        setIsLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    void refreshSession()
    return () => {
      mountedRef.current = false
    }
  }, [refreshSession])

  const login = useCallback(async (options?: string | LoginOptions) => {
    const normalized: LoginOptions =
      typeof options === 'string' ? { returnTo: options } : (options ?? {})

    const safeReturnTo = sanitizeReturnTo(normalized.returnTo)
    const params = new URLSearchParams({ returnTo: safeReturnTo })

    if (normalized.screenHint) {
      params.set('screen_hint', normalized.screenHint)
    }
    if (normalized.organization?.trim()) {
      params.set('organization', normalized.organization.trim())
    }

    const loginUrl = `/login?${params.toString()}`
    window.location.assign(loginUrl)
  }, [])

  const logout = useCallback(async (options?: LogoutOptions) => {
    const safeReturnTo = sanitizeReturnTo(options?.returnTo ?? '/login')
    const logoutUrl = `/logout?returnTo=${encodeURIComponent(safeReturnTo)}`

    setUser(null)
    setOrganization(null)
    setPermissions([])
    setIsAuthenticated(false)

    window.location.assign(logoutUrl)
  }, [])

  const hasPermission = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions]
  )

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      organization,
      permissions,
      isAuthenticated,
      isLoading,
      error,
      login,
      logout,
      refreshSession,
      hasPermission,
    }),
    [
      user,
      organization,
      permissions,
      isAuthenticated,
      isLoading,
      error,
      login,
      logout,
      refreshSession,
      hasPermission,
    ]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.')
  }
  return ctx
}

export default AuthContext
