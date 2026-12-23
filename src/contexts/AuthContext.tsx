/* eslint-disable react-hooks/set-state-in-effect */
/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react'
import { useOrgApi } from '../hooks/useOrgApi'

export type AuthRole = string | null

export interface AuthRoleState {
  role: AuthRole
  roles: string[]
  isOwner: boolean
  isAdmin: boolean
  isManager: boolean
}

export function useAuthRole(): AuthRoleState {
  const { user, organization } = useAuth() as {
    user?: { role?: string | null; roles?: string[] | null } | null
    organization?: { role?: string | null } | null
  }

  const role = organization?.role ?? user?.role ?? user?.roles?.[0] ?? null
  const roles = Array.from(
    new Set(
      [...(user?.roles ?? []), organization?.role, user?.role].filter((entry): entry is string =>
        Boolean(entry)
      )
    )
  )

  return {
    role,
    roles,
    isOwner: role === 'owner' || roles.includes('owner'),
    isAdmin: role === 'admin' || roles.includes('admin'),
    isManager: role === 'manager' || roles.includes('manager'),
  }
}

export type OrgRole = 'owner' | 'admin' | 'manager' | 'member'

export interface UserProfile {
  id: string
  email: string
  name: string
  picture?: string
  role: OrgRole
  auth0_org_id: string
  auth0_user_id: string
}

export interface OrganizationDetails {
  id: string
  auth0_org_id: string
  name: string
  slug: string
  status: 'active' | 'provisioning' | 'suspended'
  created_at?: string
}

interface SessionApiResponse {
  isAuthenticated?: boolean
  authenticated?: boolean
  user?: UserProfile
  organization?: OrganizationDetails
}

export interface LoginOptions {
  auth0OrgId?: string
  invitation?: string
  returnTo?: string
  connection?: string
}

export interface AuthContextType {
  isAuthenticated: boolean
  isLoading: boolean
  user: UserProfile | null
  organization: OrganizationDetails | null
  error: Error | null
  login: (options?: LoginOptions) => Promise<void>
  logout: (options?: { returnTo?: string }) => Promise<void>
  refreshSession: () => Promise<void>
}

const DEFAULT_RETURN_TO = 'https://app.easyops.co.za/login'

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

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { apiFetch } = useOrgApi()

  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [user, setUser] = useState<UserProfile | null>(null)
  const [organization, setOrganization] = useState<OrganizationDetails | null>(null)
  const [error, setError] = useState<Error | null>(null)

  const mountedRef = useRef(true)

  const refreshSession = useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      const response: Response = await apiFetch('/api/session', {
        method: 'GET',
        cache: 'no-store',
      })

      if (!response.ok) {
        if (response.status === 401) {
          if (!mountedRef.current) return
          setIsAuthenticated(false)
          setUser(null)
          setOrganization(null)
          return
        }
        throw new Error(`Session request failed with status ${response.status}`)
      }

      const data = (await response.json()) as SessionApiResponse
      if (!mountedRef.current) return

      if ((data.isAuthenticated ?? data.authenticated) && data.user) {
        setIsAuthenticated(true)
        setUser(data.user)
        setOrganization(data.organization ?? null)
      } else {
        setIsAuthenticated(false)
        setUser(null)
        setOrganization(null)
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return
      const normalizedError =
        err instanceof Error ? err : new Error('Unable to load authentication session.')
      console.error('[AuthContext] refreshSession error:', normalizedError)
      setIsAuthenticated(false)
      setUser(null)
      setOrganization(null)
      setError(normalizedError)
    } finally {
      if (mountedRef.current) {
        setIsLoading(false)
      }
    }
  }, [apiFetch])

  useEffect(() => {
    mountedRef.current = true
    void refreshSession()
    return () => {
      mountedRef.current = false
    }
  }, [refreshSession])

  const login = useCallback(async (options?: LoginOptions) => {
    const safeReturnTo = sanitizeReturnTo(options?.returnTo)
    const params = new URLSearchParams({ returnTo: safeReturnTo })

    if (options?.auth0OrgId?.trim()) {
      params.set('organization', options.auth0OrgId.trim())
    }
    if (options?.invitation?.trim()) {
      params.set('invitation', options.invitation.trim())
    }
    if (options?.connection?.trim()) {
      params.set('connection', options.connection.trim())
    }

    window.location.assign(`'https://app.easyops.co.za/login}`)
  }, [])

  const logout = useCallback(async (options?: { returnTo?: string }) => {
    const safeReturnTo = sanitizeReturnTo(options?.returnTo ?? '/login')
    setIsAuthenticated(false)
    setUser(null)
    setOrganization(null)
    window.location.assign(`/auth/logout?returnTo=${encodeURIComponent(safeReturnTo)}`)
  }, [])

  const value = useMemo<AuthContextType>(
    () => ({
      isAuthenticated,
      isLoading,
      user,
      organization,
      error,
      login,
      logout,
      refreshSession,
    }),
    [isAuthenticated, isLoading, user, organization, error, login, logout, refreshSession]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.')
  }
  return ctx
}

export default AuthContext
