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
