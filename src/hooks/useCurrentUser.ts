import { useCallback, useMemo } from 'react'
import { useAuth, useAuthRole, type OrgRole } from '../contexts/AuthContext'

const ROLE_RANK: Record<OrgRole, number> = {
  member: 1,
  manager: 2,
  admin: 3,
  owner: 4,
}

export interface LeaveBalanceRow {
  leave_type: string
  balance_days: number
  updated_at?: string
}

export interface ExtendedUserProfile {
  first_name?: string
  last_name?: string
  full_name?: string
  avatar_url?: string
  mobile_number?: string
  national_id?: string
  id_type?: 'sa_id' | 'passport' | ''
  address?: string
  emergency_contact_name?: string
  emergency_contact_phone?: string
  leave_balances?: LeaveBalanceRow[]
}

export const currentUserKeys = {
  all: ['current-user'] as const,
  profile: (userId?: string | null) => ['current-user', 'profile', userId ?? 'anon'] as const,
}

export interface UserPermissions {
  canManageBilling: boolean
  canManageUsers: boolean
  canEditSchedules: boolean
  canClockAttendance: boolean
  canViewReports: boolean
}

export function useCurrentUser() {
  const { user, organization, isAuthenticated, isLoading } = useAuth()
  const { role, roles, isOwner, isAdmin } = useAuthRole()

  const activeOrgId = user?.auth0_org_id ?? organization?.auth0_org_id ?? null

  const normalizedRole = useMemo<OrgRole>(() => {
    const raw = (role ?? user?.role ?? 'member').toString().toLowerCase()
    return raw in ROLE_RANK ? (raw as OrgRole) : 'member'
  }, [role, user?.role])

  const hasRoleAtLeast = useCallback(
    (required: OrgRole) => ROLE_RANK[normalizedRole] >= ROLE_RANK[required],
    [normalizedRole]
  )

  const isManager = normalizedRole === 'manager' || roles.includes('manager')
  const isMember = normalizedRole === 'member' || roles.includes('member')

  const profile = useMemo<ExtendedUserProfile | null>(() => {
    if (!user) return null
    const extra = user as ExtendedUserProfile
    const [first = '', ...rest] = (user.name ?? '').trim().split(/\s+/)
    return {
      first_name: extra.first_name ?? first,
      last_name: extra.last_name ?? rest.join(' '),
      full_name: extra.full_name ?? user.name ?? '',
      avatar_url: extra.avatar_url ?? user.picture,
      mobile_number: extra.mobile_number ?? '',
      national_id: extra.national_id ?? '',
      id_type: extra.id_type ?? '',
      address: extra.address ?? '',
      emergency_contact_name: extra.emergency_contact_name ?? '',
      emergency_contact_phone: extra.emergency_contact_phone ?? '',
      leave_balances: extra.leave_balances ?? [],
    }
  }, [user])

  const userDisplayName = useMemo(() => {
    if (!user) return 'Guest User'
    const trimmedName = user.name?.trim()
    if (trimmedName) return trimmedName
    const localPart = user.email?.split('@')[0]?.trim()
    return localPart || 'Guest User'
  }, [user])

  const organizationSlug = useMemo(() => {
    if (!organization) return 'default'
    const raw = (organization.slug || organization.name || 'default').trim().toLowerCase()
    const slug = raw.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    return slug || 'default'
  }, [organization])

  const permissions = useMemo<UserPermissions>(
    () => ({
      canManageBilling: hasRoleAtLeast('owner'),
      canManageUsers: hasRoleAtLeast('admin'),
      canEditSchedules: hasRoleAtLeast('manager'),
      canClockAttendance: hasRoleAtLeast('member'),
      canViewReports: hasRoleAtLeast('manager'),
    }),
    [hasRoleAtLeast]
  )

  return {
    user,
    profile,
    organization,
    activeOrgId,
    isAuthenticated,
    isLoading,
    role: normalizedRole,
    userDisplayName,
    organizationSlug,
    isOwner,
    isAdmin,
    isManager,
    isMember,
    hasRoleAtLeast,
    permissions,
  }
}

export default useCurrentUser
