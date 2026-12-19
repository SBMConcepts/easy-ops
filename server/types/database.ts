import type { OrgRole } from '../lib/permissions.js'

export interface UserCredentialsRow {
  id: string
  email: string
  email_verified: boolean
  name: string
  created_at: string
  updated_at: string
}

export interface OrgMemberRow {
  org_id: string
  user_id: string
  role: OrgRole
  created_at: string
  updated_at: string
}

export interface OrgSiteRow {
  id: string
  org_id: string
  name: string
  location: string
  latitude?: number | null
  longitude?: number | null
  radius_meters?: number | null
  archived_at?: string | null
  created_at?: string
  updated_at?: string
}

export interface OrgInvitationRow {
  id: string
  org_id: string
  email: string
  role: Exclude<OrgRole, 'owner'>
  token_hash: string
  invited_by: string
  status: 'pending' | 'accepted' | 'revoked' | 'expired'
  expires_at: string
  accepted_at?: string | null
  created_at: string
}

export interface AttendanceRecordRow {
  id: string
  org_id: string
  user_id: string
  user_name: string
  site_id: string
  clock_in: string
  clock_out?: string | null
  total_hours?: number | null
  status: 'on_site' | 'completed'
  bcea_overtime_flag: boolean
}
