// Role-based access control for the EasyOps multi-tenant backend.
//
// Access tiers map 1:1 to the `org_members.role` CHECK constraint in the
// database (owner > admin > manager > member). These are the ONLY values used
// for gating API access.

// Job roles live in `org_roles` (`name` is a free-form title; the optional
// `base_role` column is the `org_role` enum: owner, admin, manager, member).
// They describe a person's position in the org and are stored separately. When
// a job role needs to be resolved to an access tier (e.g. accepting an invite,
// syncing membership), use `jobRoleToTier`.

/** An `org_members.role` access tier, ordered lowest (`member`) to highest (`owner`) privilege. */
export type AccessRole = 'owner' | 'admin' | 'manager' | 'member'

const ACCESS_ROLES = new Set<AccessRole>(['owner', 'admin', 'manager', 'member'])

export function isAccessRole(value: unknown): value is AccessRole {
  return typeof value === 'string' && ACCESS_ROLES.has(value as AccessRole)
}

/**
 * Maps a free-form job role or tier string to a canonical AccessRole.
 * Unknown or unmapped values safely fall back to 'member' rather than returning undefined.
 */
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
