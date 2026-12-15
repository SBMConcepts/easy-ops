/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { useOrgApi } from '../hooks/useOrgApi'
import type { CurrentUserProfile } from '../hooks/useCurrentUser'
import type { Permission } from '../lib/permissions'
import type { Session } from '@supabase/supabase-js'

export type OrgRole = 'owner' | 'admin' | 'manager' | 'member'

export interface AuthUser {
  id: string
  auth0_org_id: string
  auth0_user_id: string
  full_name: string
  first_name: string
  last_name: string
  email: string
  department_id: string
  department_name: string
  manager_id: string
  manager_name: string
  avatar_url: string
  mobile_number: string
  address: string
  employment_type: string
  employee_code: string
  site_id: string
  site_name: string
  job_role_id: string
  job_role_name: string
  shift_id: string
  shift_name: string
  hourly_rate: number
  tax_number: string
  national_id: string
  id_type: 'sa_id' | 'passport'
  emergency_contact_name: string
  emergency_contact_phone: string
  status: string
  role: OrgRole
  permissions: Permission[]
}

export interface AuthOrganization {
  id: string
  auth0_org_id: string
  name: string
  slug: string | null
  plan: string | null
  status: string
  industry: string
  country: string
  logo_url: string
  metadata: Record<string, unknown>
}

interface AuthContextType {
  user: AuthUser | null
  session: Session | null
  organization: AuthOrganization | null
  isAuthenticated: boolean
  isLoading: boolean
  login: (options?: {
    auth0OrgId?: string
    invitation?: string
    connection?: 'google-oauth2' | 'sms'
    returnTo?: string
  }) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

interface SessionStatusResponse {
  authenticated?: boolean
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  organization: null,
  isAuthenticated: false,
  isLoading: true,
  login: async () => {},
  logout: () => {},
  refreshUser: async () => {},
})

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { apiFetch } = useOrgApi()

  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [organization, setOrganization] = useState<AuthOrganization | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [status, setStatus] = useState<'loading' | 'authed' | 'anon'>('loading')

  const loadProfile = useCallback(async (): Promise<boolean> => {
    const profile = await apiFetch<CurrentUserProfile>('/userinfo')
    if (!profile?.auth0_user_id || !profile?.auth0_org_id) {
      return false
    }

    setUser({
      id: profile.auth0_user_id,
      auth0_org_id: profile.auth0_org_id,
      auth0_user_id: profile.auth0_user_id,
      full_name: profile.full_name,
      first_name: profile.first_name,
      last_name: profile.last_name,
      email: profile.email,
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
      hourly_rate: profile.hourly_rate || 0,
      tax_number: profile.tax_number || '',
      national_id: profile.national_id || '',
      id_type: profile.id_type || 'sa_id',
      emergency_contact_name: profile.emergency_contact_name || '',
      emergency_contact_phone: profile.emergency_contact_phone || '',
      status: profile.status || '',
      role: profile.role,
      permissions: profile.permissions ?? [],
    })

    setOrganization({
      id: profile.auth0_org_id,
      name: profile.org_name,
      auth0_org_id: profile.auth0_org_id,
      status: profile.org_status,
      plan: profile.plan,
      logo_url: profile.org_logo || '',
      country: profile.org_country,
      industry: profile.org_industry || '',
      slug: profile.org_name.toLowerCase().replace(/\s+/g, '-'),
      metadata: {},
    })

    return true
  }, [apiFetch])

  const refreshUser = useCallback(async () => {
    try {
      const ok = await loadProfile()
      if (ok) {
        setStatus('authed')
      }
    } catch (err) {
      console.error('Failed to refresh profile context:', err)
    } finally {
      setIsLoading(false)
    }
  }, [loadProfile])

  useEffect(() => {
    let cancelled = false

    const setLoggedOutState = () => {
      if (cancelled) return
      setUser(null)
      setOrganization(null)
      setSession(null)
      setStatus('anon')
      setIsLoading(false)
    }

    const boot = async () => {
      setIsLoading(true)
      try {
        const sessionRes = await apiFetch<SessionStatusResponse>('/session', {
          onUnauthorized: 'null',
        })
        if (cancelled) return

        if (!sessionRes || sessionRes.authenticated === false) {
          setLoggedOutState()
          return
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Unexpected error checking session:', err)
          setLoggedOutState()
        }
        return
      }

      try {
        const ok = await loadProfile()
        if (cancelled) return
        if (ok) {
          setStatus('authed')
        } else {
          setUser(null)
          setOrganization(null)
          setStatus('anon')
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load profile context:', err)
          setUser(null)
          setOrganization(null)
          setStatus('anon')
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    void boot()
    return () => {
      cancelled = true
    }
  }, [apiFetch, loadProfile])

  const login = useCallback(
    async (options?: {
      auth0OrgId?: string
      invitation?: string
      connection?: 'google-oauth2' | 'sms'
      returnTo?: string
    }) => {
      const params = new URLSearchParams()
      if (options?.auth0OrgId) params.set('organization', options.auth0OrgId)
      if (options?.invitation) params.set('invitation', options.invitation)
      if (options?.connection) params.set('connection', options.connection)
      if (
        options?.returnTo &&
        options.returnTo.startsWith('/') &&
        !options.returnTo.startsWith('//')
      ) {
        params.set('returnTo', options.returnTo)
      }
      const qs = params.toString()
      window.location.href = `/api/login${qs ? `?${qs}` : ''}`
    },
    []
  )

  const logout = useCallback(() => {
    setUser(null)
    setOrganization(null)
    setSession(null)
    setStatus('anon')
    setIsLoading(false)
    window.location.href = '/api/logout'
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        organization,
        isAuthenticated: status === 'authed' && Boolean(user) && Boolean(organization),
        isLoading,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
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

  const hasMinRole = (required: OrgRole) => {
    if (!user) return false
    return ROLE_HIERARCHY[user.role] >= ROLE_HIERARCHY[required]
  }

  const hasPermission = (permission: Permission) => {
    return !!user?.permissions?.includes(permission)
  }

  return {
    hasMinRole,
    hasPermission,
    isOwner: user?.role === 'owner',
    isManager: hasMinRole('manager'),
    isAdmin: hasMinRole('admin'),
    isMember: hasMinRole('member'),
  }
}
