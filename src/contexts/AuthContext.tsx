/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react'
import { useOrgApi } from '../hooks/useOrgApi'
import type { Permission } from '../lib/permissions'

export type OrgRole = 'owner' | 'admin' | 'manager' | 'member'

export interface AuthUser {
  id: string
  auth0_org_id: string
  auth0_user_id: string
  full_name: string
  first_name?: string
  last_name?: string
  email: string
  department_id?: string
  department_name?: string
  manager_id?: string
  manager_name?: string
  avatar_url?: string
  mobile_number?: string
  address?: string
  employment_type?: string
  employee_code?: string
  site_id?: string
  site_name?: string
  job_role_id?: string
  job_role_name?: string
  shift_id?: string
  shift_name?: string
  hourly_rate?: number
  tax_number?: string
  national_id?: string
  id_type?: 'sa_id' | 'passport'
  emergency_contact_name?: string
  emergency_contact_phone?: string
  status?: string
  role: OrgRole
  permissions: Permission[]
}

export interface AuthOrganization {
  id: string
  auth0_org_id: string
  name: string
  slug: string | null
  plan?: string | null
  status: 'active' | 'provisioning' | 'suspended' | string
  industry?: string
  country?: string
  logo_url?: string
  metadata?: Record<string, unknown>
}

interface SessionStatusResponse {
  authenticated?: boolean
}

interface UserInfoResponse {
  auth0_user_id?: string
  auth0_org_id?: string
  full_name?: string
  name?: string
  first_name?: string
  last_name?: string
  email?: string
  department_id?: string
  department_name?: string
  manager_id?: string
  manager_name?: string
  avatar_url?: string
  mobile_number?: string
  address?: string
  employment_type?: string
  employee_code?: string
  site_id?: string
  site_name?: string
  job_role_id?: string
  job_role_name?: string
  shift_id?: string
  shift_name?: string
  hourly_rate?: number
  tax_number?: string
  national_id?: string
  id_type?: 'sa_id' | 'passport'
  emergency_contact_name?: string
  emergency_contact_phone?: string
  status?: string
  role?: OrgRole
  permissions?: Permission[]
  org_name?: string
  org_status?: string
  plan?: string | null
  org_logo?: string
  org_country?: string
  org_industry?: string
}

interface AuthContextType {
  user: AuthUser | null
  organization: AuthOrganization | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (options?: {
    auth0OrgId?: string
    invitation?: string
    connection?: string
    returnTo?: string
  }) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  organization: null,
  isAuthenticated: false,
  isLoading: true,
  login: async () => {},
  logout: () => {},
  refreshUser: async () => {},
})

const APP_HOST = (import.meta.env.VITE_APP_HOST || 'app.easyops.co.za').trim()
const APP_URL = (import.meta.env.VITE_APP_URL || `https://${APP_HOST}`).trim().replace(/\/+$/, '')

function isAppHost(): boolean {
  if (typeof window === 'undefined') return true
  const { hostname } = window.location
  return (
    hostname === APP_HOST ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.vercel.app')
  )
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { fetchJson } = useOrgApi()

  const [user, setUser] = useState<AuthUser | null>(null)
  const [organization, setOrganization] = useState<AuthOrganization | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false)

  const clearAuthState = useCallback(() => {
    setUser(null)
    setOrganization(null)
    setIsAuthenticated(false)
    setIsLoading(false)
  }, [])

  const loadProfile = useCallback(async (): Promise<boolean> => {
    try {
      const profile = await fetchJson<UserInfoResponse>('/userinfo')
      if (!profile?.auth0_user_id || !profile?.auth0_org_id) {
        return false
      }

      setUser({
        id: profile.auth0_user_id,
        auth0_org_id: profile.auth0_org_id,
        auth0_user_id: profile.auth0_user_id,
        full_name: profile.full_name || profile.name || '',
        first_name: profile.first_name || '',
        last_name: profile.last_name || '',
        email: profile.email || '',
        department_id: profile.department_id || '',
        department_name: profile.department_name || '',
        manager_id: profile.manager_id || '',
        manager_name: profile.manager_name || '',
        avatar_url: profile.avatar_url || '',
        mobile_number: profile.mobile_number || '',
        address: profile.address || '',
        employment_type: profile.employment_type || '',
        employee_code: profile.employee_code || '',
        site_id: profile.site_id || '',
        site_name: profile.site_name || '',
        job_role_id: profile.job_role_id || '',
        job_role_name: profile.job_role_name || '',
        shift_id: profile.shift_id || '',
        shift_name: profile.shift_name || '',
        hourly_rate: profile.hourly_rate ?? 0,
        tax_number: profile.tax_number || '',
        national_id: profile.national_id || '',
        id_type: profile.id_type || 'sa_id',
        emergency_contact_name: profile.emergency_contact_name || '',
        emergency_contact_phone: profile.emergency_contact_phone || '',
        status: profile.status || 'active',
        role: profile.role || 'member',
        permissions: profile.permissions ?? [],
      })

      setOrganization({
        id: profile.auth0_org_id,
        auth0_org_id: profile.auth0_org_id,
        name: profile.org_name || 'EasyOps Workspace',
        slug: profile.org_name ? profile.org_name.trim().toLowerCase().replace(/\s+/g, '-') : null,
        status: profile.org_status || 'active',
        plan: profile.plan ?? 'enterprise',
        logo_url: profile.org_logo || '',
        country: profile.org_country || 'ZA',
        industry: profile.org_industry || '',
        metadata: {},
      })

      return true
    } catch (err) {
      console.warn('[AuthContext] Profile load failed:', err)
      return false
    }
  }, [fetchJson])

  const refreshUser = useCallback(async () => {
    setIsLoading(true)
    try {
      const ok = await loadProfile()
      if (ok) {
        setIsAuthenticated(true)
      } else {
        clearAuthState()
      }
    } finally {
      setIsLoading(false)
    }
  }, [clearAuthState, loadProfile])

  useEffect(() => {
    let cancelled = false

    const bootSession = async () => {
      if (!isAppHost()) {
        if (!cancelled) clearAuthState()
        return
      }

      setIsLoading(true)

      try {
        const sessionRes = await fetchJson<SessionStatusResponse>('/session')
        if (cancelled) return

        if (!sessionRes || sessionRes.authenticated === false) {
          clearAuthState()
          return
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('[AuthContext] Session check unauthenticated on app host:', err)
          clearAuthState()
        }
        return
      }

      try {
        const ok = await loadProfile()
        if (cancelled) return
        if (ok) {
          setIsAuthenticated(true)
        } else {
          clearAuthState()
        }
      } catch {
        if (!cancelled) clearAuthState()
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    void bootSession()
    return () => {
      cancelled = true
    }
  }, [fetchJson, clearAuthState, loadProfile])

  const login = useCallback(
    async (options?: {
      auth0OrgId?: string
      invitation?: string
      connection?: string
      returnTo?: string
    }) => {
      const params = new URLSearchParams()
      if (options?.auth0OrgId) params.set('organization', options.auth0OrgId)
      if (options?.invitation) params.set('invitation', options.invitation)
      if (options?.connection) params.set('connection', options.connection)

      const safeReturnTo =
        options?.returnTo &&
        options.returnTo.startsWith('/') &&
        !options.returnTo.startsWith('//') &&
        !options.returnTo.includes(':\\')
          ? options.returnTo
          : '/app'

      params.set('returnTo', safeReturnTo)
      window.location.assign(`${APP_URL}/api/login?${params.toString()}`)
    },
    []
  )

  const logout = useCallback(() => {
    clearAuthState()
    window.location.assign(`${APP_URL}/auth/logout`)
  }, [clearAuthState])

  const contextValue = useMemo(
    () => ({
      user,
      organization,
      isAuthenticated: isAuthenticated && Boolean(user) && Boolean(organization),
      isLoading,
      login,
      logout,
      refreshUser,
    }),
    [user, organization, isAuthenticated, isLoading, login, logout, refreshUser]
  )

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

const ROLE_HIERARCHY: Record<OrgRole, number> = {
  member: 0,
  manager: 1,
  admin: 2,
  owner: 3,
}

export const useAuthRole = () => {
  const { user } = useAuth()

  const role: OrgRole = user?.role || 'member'
  const userLevel = ROLE_HIERARCHY[role] ?? 0

  const hasMinRole = useCallback(
    (required: OrgRole): boolean => {
      if (!user) return false
      return userLevel >= (ROLE_HIERARCHY[required] ?? 0)
    },
    [user, userLevel]
  )

  const hasPermission = useCallback(
    (permission: Permission): boolean => {
      return Boolean(user?.permissions?.includes(permission))
    },
    [user]
  )

  return {
    role,
    userLevel,
    hasMinRole,
    hasPermission,
    isOwner: role === 'owner',
    isAdmin: userLevel >= ROLE_HIERARCHY.admin,
    isManager: userLevel >= ROLE_HIERARCHY.manager,
    isMember: Boolean(user),
  }
}

export default AuthContext
