import { supabaseAdmin } from './supabase-admin.js'
import type { Database } from '../types/supabase.js'

export interface ActiveOrgMember {
  id: string
  auth0_user_id: string
  auth0_org_id: string
  role: Database['public']['Enums']['org_role']
}

export async function findActiveOrgMember(
  orgId: string,
  userId: string
): Promise<ActiveOrgMember | null> {
  const { data, error } = await supabaseAdmin
    .from('org_members')
    .select('id, auth0_user_id, auth0_org_id, role')
    .eq('auth0_org_id', orgId)
    .eq('auth0_user_id', userId)
    .eq('status', 'active')
    .maybeSingle()

  if (error) {
    console.error('findActiveOrgMember failed:', error)
    throw new Error('Failed to look up active organization membership.')
  }
  return data
}
