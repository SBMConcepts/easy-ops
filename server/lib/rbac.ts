export type OrgRole = 'owner' | 'admin' | 'manager' | 'member'
export type AccessRole = 'owner' | 'admin' | 'manager' | 'member' | 'viewer'

export type CorePermission =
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

export type ExtendedPermission =
  | 'read:org_departments'
  | 'write:org_departments'
  | 'delete:org_departments'
  | 'read:org_members'
  | 'write:org_members'
  | 'delete:org_members'
  | 'read:org_leave'
  | 'write:org_leave'
  | 'read:org_attendance'
  | 'write:org_attendance'
  | 'read:subscriptions'
  | 'read:org_roles'
  | 'write:org_roles'
  | 'delete:org_roles'
  | 'read:org_roster_shifts'
  | 'write:org_roster_shifts'
  | 'delete:org_roster_shifts'
  | 'read:org_shifts'
  | 'write:org_shifts'
  | 'delete:org_shifts'
  | 'read:labour_forecasts'
  | 'write:labour_forecasts'
  | 'read:labour_alerts'
  | 'write:labour_alerts'
  | 'read:payroll_exports'
  | 'write:payroll_exports'
  | 'read:safety_templates'
  | 'write:safety_templates'
  | 'delete:safety_templates'
  | 'read:safety_checklists'
  | 'write:safety_checklists'
  | 'read:incident_reports'
  | 'write:incident_reports'
  | 'read:support_tickets'
  | 'write:support_tickets'
  | 'write:support_messages'
  | 'read:csm_assignments'
  | 'write:csm_assignments'

export type Permission = CorePermission | ExtendedPermission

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
    'read:org_departments',
    'write:org_departments',
    'delete:org_departments',
    'read:org_members',
    'write:org_members',
    'delete:org_members',
    'read:org_leave',
    'write:org_leave',
    'read:org_attendance',
    'write:org_attendance',
    'read:subscriptions',
    'read:org_roles',
    'write:org_roles',
    'delete:org_roles',
    'read:org_roster_shifts',
    'write:org_roster_shifts',
    'delete:org_roster_shifts',
    'read:org_shifts',
    'write:org_shifts',
    'delete:org_shifts',
    'read:labour_forecasts',
    'write:labour_forecasts',
    'read:labour_alerts',
    'write:labour_alerts',
    'read:payroll_exports',
    'write:payroll_exports',
    'read:safety_templates',
    'write:safety_templates',
    'delete:safety_templates',
    'read:safety_checklists',
    'write:safety_checklists',
    'read:incident_reports',
    'write:incident_reports',
    'read:support_tickets',
    'write:support_tickets',
    'write:support_messages',
    'read:csm_assignments',
    'write:csm_assignments',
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
    'read:org_departments',
    'write:org_departments',
    'read:org_members',
    'write:org_members',
    'read:org_leave',
    'write:org_leave',
    'read:org_attendance',
    'write:org_attendance',
    'read:subscriptions',
    'read:org_roles',
    'write:org_roles',
    'read:org_roster_shifts',
    'write:org_roster_shifts',
    'delete:org_roster_shifts',
    'read:org_shifts',
    'write:org_shifts',
    'delete:org_shifts',
    'read:labour_forecasts',
    'write:labour_forecasts',
    'read:labour_alerts',
    'write:labour_alerts',
    'read:payroll_exports',
    'write:payroll_exports',
    'read:safety_templates',
    'write:safety_templates',
    'read:safety_checklists',
    'write:safety_checklists',
    'read:incident_reports',
    'write:incident_reports',
    'read:support_tickets',
    'write:support_tickets',
    'write:support_messages',
    'read:csm_assignments',
  ],
  manager: [
    'read:attendance',
    'write:attendance',
    'read:roster',
    'write:roster',
    'read:leave',
    'write:leave',
    'read:compliance',
    'read:org_departments',
    'read:org_members',
    'read:org_leave',
    'read:org_attendance',
    'write:org_attendance',
    'read:org_roles',
    'read:org_roster_shifts',
    'write:org_roster_shifts',
    'read:org_shifts',
    'read:labour_forecasts',
    'read:labour_alerts',
    'read:safety_templates',
    'read:safety_checklists',
    'write:safety_checklists',
    'read:incident_reports',
    'write:incident_reports',
    'read:support_tickets',
    'write:support_messages',
  ],
  member: [
    'read:attendance',
    'read:roster',
    'read:leave',
    'read:org_leave',
    'read:safety_checklists',
    'write:incident_reports',
    'read:support_tickets',
    'write:support_messages',
  ],
} as const

export const INVITABLE_ROLES: readonly Exclude<OrgRole, 'owner'>[] = [
  'admin',
  'manager',
  'member',
] as const

export function isOrgRole(value: unknown): value is OrgRole {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ROLE_RANK, value)
}

const ACCESS_ROLES: ReadonlySet<string> = new Set<AccessRole>([
  'owner',
  'admin',
  'manager',
  'member',
  'viewer',
])

export function isAccessRole(value: unknown): value is AccessRole {
  return typeof value === 'string' && ACCESS_ROLES.has(value)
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

export function roleHasPermission(
  role: string | null | undefined,
  permission: Permission
): boolean {
  if (typeof role !== 'string') {
    return false
  }
  const normalized = role.trim().toLowerCase()
  if (!isOrgRole(normalized)) {
    return false
  }
  return ROLE_PERMISSIONS[normalized].includes(permission)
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
