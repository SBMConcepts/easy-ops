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

export type OrgRole = 'owner' | 'admin' | 'manager' | 'member'

export interface UserProfile {
  id: string
  email: string
  name: string
  picture?: string
  role: OrgRole
  auth0_user_id: string
}

export interface OrganizationDetails {
  id: string
  auth0_org_id: string
  name: string
  slug: string
  status: 'active' | 'provisioning' | 'suspended'
  created_at: string
}

interface SessionApiResponse {
  isAuthenticated: boolean
  user?: UserProfile
  organization?: OrganizationDetails
}

export interface LoginOptions {
  auth0OrgId?: string
  invitation?: string
  returnTo?: string
  connection?: string
}

export interface LogoutOptions {
  returnTo?: string
}

export interface AuthContextType {
  isAuthenticated: boolean
  isLoading: boolean
  user: UserProfile | null
  organization: OrganizationDetails | null
  activeOrgId: string | null
  error: Error | null
  login: (options?: LoginOptions) => Promise<void>
  logout: (options?: LogoutOptions) => Promise<void>
  refreshSession: () => Promise<SessionApiResponse | null>
}

const DEFAULT_RETURN_TO = '/dashboard'
const AuthContext = createContext<AuthContextType | null>(null)

function getSafeReturnTo(returnTo?: string): string {
  if (
    returnTo &&
    returnTo.startsWith('/') &&
    !returnTo.startsWith('//') &&
    !returnTo.includes(':\\')
  ) {
    return returnTo
  }
  if (typeof window !== 'undefined') {
    const current = `${window.location.pathname}${window.location.search}`
    if (current.startsWith('/') && !current.startsWith('//') && !current.includes(':\\')) {
      return current
    }
  }
  return DEFAULT_RETURN_TO
}

function resolveAuthEntryUrl(
  endpoint: '/api/login' | '/api/logout',
  params: URLSearchParams
): string {
  const env = typeof import.meta !== 'undefined' ? import.meta.env : undefined
  const rawBase = (
    env?.VITE_APP_BASE_URL?.trim() ||
    env?.VITE_API_BASE_URL?.trim() ||
    env?.APP_BASE_URL?.trim() ||
    '/api'
  ).replace(/\/+$/, '')

  const query = params.toString()
  const suffix = query ? `?${query}` : ''

  if (/^https?:\/\//i.test(rawBase)) {
    const origin = rawBase.replace(/\/api$/, '')
    return `${origin}${endpoint}${suffix}`
  }
  return `${endpoint}${suffix}`
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { apiFetch } = useOrgApi()

  const [user, setUser] = useState<UserProfile | null>(null)
  const [organization, setOrganization] = useState<OrganizationDetails | null>(null)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const fetchSession = useCallback(
    async (options?: {
      showLoading?: boolean
      signal?: AbortSignal
    }): Promise<SessionApiResponse | null> => {
      const showLoading = options?.showLoading ?? false
      if (showLoading && mountedRef.current) {
        setIsLoading(true)
        setError(null)
      }

      try {
        const data = await apiFetch<SessionApiResponse>('/auth/session', {
          method: 'GET',
          onUnauthorized: 'null',
          timeoutMs: 10_000,
          signal: options?.signal,
        })

        if (!mountedRef.current || options?.signal?.aborted) return null

        if (data?.isAuthenticated && data.user) {
          setIsAuthenticated(true)
          setUser(data.user)
          setOrganization(data.organization ?? null)
        } else {
          setIsAuthenticated(false)
          setUser(null)
          setOrganization(null)
        }

        setError(null)
        return data
      } catch (err) {
        if (!mountedRef.current || options?.signal?.aborted) return null
        if (err instanceof DOMException && err.name === 'AbortError') return null

        const normalized = err instanceof Error ? err : new Error('Failed to load session.')
        setError(normalized)
        setIsAuthenticated(false)
        setUser(null)
        setOrganization(null)
        return null
      } finally {
        if (mountedRef.current && !options?.signal?.aborted) {
          setIsLoading(false)
        }
      }
    },
    [apiFetch]
  )

  const refreshSession = useCallback(() => fetchSession({ showLoading: true }), [fetchSession])

  useEffect(() => {
    const controller = new AbortController()

    void (async () => {
      await fetchSession({ showLoading: false, signal: controller.signal })
    })()

    return () => {
      controller.abort()
    }
  }, [fetchSession])

  const login = useCallback(async (options: LoginOptions = {}): Promise<void> => {
    if (typeof window === 'undefined') return

    const params = new URLSearchParams({
      returnTo: getSafeReturnTo(options.returnTo),
    })

    if (options.auth0OrgId) {
      params.set('organization', options.auth0OrgId)
    }
    if (options.invitation) {
      params.set('invitation', options.invitation)
    }
    if (options.connection) {
      params.set('connection', options.connection)
    }

    window.location.assign(resolveAuthEntryUrl('/api/login', params))
  }, [])

  const logout = useCallback(async (options: LogoutOptions = {}): Promise<void> => {
    if (typeof window === 'undefined') return

    const params = new URLSearchParams({
      returnTo: getSafeReturnTo(options.returnTo || '/'),
    })

    setIsAuthenticated(false)
    setUser(null)
    setOrganization(null)
    window.location.assign(resolveAuthEntryUrl('/api/logout', params))
  }, [])

  const activeOrgId = organization?.id ?? null

  const value = useMemo<AuthContextType>(
    () => ({
      isAuthenticated,
      isLoading,
      user,
      organization,
      activeOrgId,
      error,
      login,
      logout,
      refreshSession,
    }),
    [
      isAuthenticated,
      isLoading,
      user,
      organization,
      activeOrgId,
      error,
      login,
      logout,
      refreshSession,
    ]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
const ROLE_RANK: Record<OrgRole, number> = {
  member: 1,
  manager: 2,
  admin: 3,
  owner: 4,
}
export function useAuthRole() {
  const { user, organization } = useAuth()
  const role: OrgRole = user?.role ?? 'member'
  const rank = ROLE_RANK[role] ?? 1
  const isSuspended = organization?.status === 'suspended'

  const hasRoleAtLeast = useCallback(
    (minimumRole: OrgRole) => !isSuspended && rank >= ROLE_RANK[minimumRole],
    [isSuspended, rank]
  )

  return {
    role,
    isOwner: !isSuspended && role === 'owner',
    isAdmin: !isSuspended && rank >= ROLE_RANK.admin,
    isManager: !isSuspended && rank >= ROLE_RANK.manager,
    isMember: !isSuspended && rank >= ROLE_RANK.member,
    hasRoleAtLeast,
  }
}
export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.')
  }
  return ctx
}

export default AuthContext
