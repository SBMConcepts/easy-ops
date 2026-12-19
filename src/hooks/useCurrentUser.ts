import { useMemo } from 'react'
import { useAuth, useAuthRole } from '../contexts/AuthContext'

export interface UserPermissions {
  canManageBilling: boolean
  canManageUsers: boolean
  canEditSchedules: boolean
  canClockAttendance: boolean
  canViewReports: boolean
}

export function useCurrentUser() {
  const { user, organization, activeOrgId, isAuthenticated, isLoading } = useAuth()
  const { role, isOwner, isAdmin, isManager, isMember, hasRoleAtLeast } = useAuthRole()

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
    organization,
    activeOrgId,
    isAuthenticated,
    isLoading,
    role,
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
