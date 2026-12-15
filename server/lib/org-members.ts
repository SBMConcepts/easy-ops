import { supabaseAdmin } from './supabase-admin.js'
import type { Database } from '../types/supabase.js'

export type OrgMemberRole = Database['public']['Enums']['org_role']

export interface ActiveOrgMember {
  id: string
  auth0_org_id: string
  auth0_user_id: string
  role: OrgMemberRole
  status: string
}

export async function findActiveOrgMember(
  orgId: string,
  auth0UserId: string
): Promise<ActiveOrgMember | null> {
  const { data, error } = await supabaseAdmin
    .from('org_members')
    .select('id, auth0_org_id, auth0_user_id, role, status')
    .eq('auth0_org_id', orgId)
    .eq('auth0_user_id', auth0UserId)
    .eq('status', 'active')
    .maybeSingle()

  if (error) {
    console.error('findActiveOrgMember failed:', error)
    throw new Error('Failed to verify active organization membership.')
  }

  return (data as ActiveOrgMember | null) ?? null
}

export default findActiveOrgMember
