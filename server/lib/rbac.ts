export type AccessRole = 'owner' | 'admin' | 'manager' | 'member'

const ACCESS_ROLES = new Set<AccessRole>(['owner', 'admin', 'manager', 'member'])

const ROLE_RANK: Record<AccessRole, number> = {
  member: 1,
  manager: 2,
  admin: 3,
  owner: 4,
}

export function isAccessRole(value: unknown): value is AccessRole {
  return typeof value === 'string' && ACCESS_ROLES.has(value as AccessRole)
}

export function hasRequiredRole(
  currentRole: string | null | undefined,
  minRole: AccessRole
): boolean {
  if (!isAccessRole(currentRole)) return false
  return ROLE_RANK[currentRole] >= ROLE_RANK[minRole]
}

export function jobRoleToTier(jobRole?: string | null): AccessRole {
  if (!jobRole) return 'member'
  const normalized = jobRole.trim().toLowerCase()
  if (isAccessRole(normalized)) return normalized
  if (['org_owner', 'super_admin'].includes(normalized)) return 'owner'
  if (['org_admin', 'administrator', 'hr_admin'].includes(normalized)) return 'admin'
  if (['supervisor', 'team_lead', 'site_manager', 'fleet_manager'].includes(normalized)) {
    return 'manager'
  }
  return 'member'
}
