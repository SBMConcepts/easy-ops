export type OrgRole = 'owner' | 'admin' | 'manager' | 'member'

export type Permission =
  | 'read:attendance'
  | 'write:attendance'
  | 'read:roster'
  | 'write:roster'
  | 'read:leave'
  | 'write:leave'
  | 'read:compliance'
  | 'write:invitations'
  | 'manage:billing'
  | 'manage:organization'
  | 'manage:sites'

export const ROLE_RANK: Record<OrgRole, number> = {
  member: 1,
  manager: 2,
  admin: 3,
  owner: 4,
} as const

export const ROLE_PERMISSIONS: Record<OrgRole, readonly Permission[]> = {
  owner: [
    'read:attendance',
    'write:attendance',
    'read:roster',
    'write:roster',
    'read:leave',
    'write:leave',
    'read:compliance',
    'write:invitations',
    'manage:billing',
    'manage:organization',
    'manage:sites',
  ],
  admin: [
    'read:attendance',
    'write:attendance',
    'read:roster',
    'write:roster',
    'read:leave',
    'write:leave',
    'read:compliance',
    'write:invitations',
    'manage:sites',
  ],
  manager: [
    'read:attendance',
    'write:attendance',
    'read:roster',
    'write:roster',
    'read:leave',
    'write:leave',
    'read:compliance',
  ],
  member: ['read:attendance', 'read:roster', 'read:leave'],
} as const

export const INVITABLE_ROLES: readonly Exclude<OrgRole, 'owner'>[] = [
  'admin',
  'manager',
  'member',
] as const

export function isOrgRole(value: unknown): value is OrgRole {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ROLE_RANK, value)
}

export function normalizeRole(rawRole: unknown, fallback: OrgRole = 'member'): OrgRole {
  if (typeof rawRole === 'string') {
    const normalized = rawRole.trim().toLowerCase()
    if (isOrgRole(normalized)) {
      return normalized
    }
  }
  return fallback
}

export function hasMinRole(userRole: OrgRole | null | undefined, requiredRole: OrgRole): boolean {
  if (!userRole || !isOrgRole(userRole)) {
    return false
  }
  return ROLE_RANK[userRole] >= ROLE_RANK[requiredRole]
}

export function hasAnyRole(
  userRole: OrgRole | null | undefined,
  allowedRoles: readonly OrgRole[]
): boolean {
  if (!userRole || !isOrgRole(userRole)) {
    return false
  }
  return allowedRoles.includes(userRole)
}

export function hasPermission(role: OrgRole | null | undefined, permission: Permission): boolean {
  if (!role || !isOrgRole(role)) {
    return false
  }
  return ROLE_PERMISSIONS[role].includes(permission)
}

export function hasAllPermissions(
  role: OrgRole | null | undefined,
  permissions: readonly Permission[]
): boolean {
  if (!role || !isOrgRole(role)) {
    return false
  }
  const allowed = ROLE_PERMISSIONS[role]
  return permissions.every((permission) => allowed.includes(permission))
}

export function canInviteRole(actorRole: OrgRole | null | undefined, targetRole: OrgRole): boolean {
  if (!actorRole || !isOrgRole(actorRole)) {
    return false
  }
  if (targetRole === 'owner') {
    return false
  }
  if (actorRole === 'owner') {
    return true
  }
  if (actorRole === 'admin') {
    return targetRole === 'manager' || targetRole === 'member'
  }
  return false
}
