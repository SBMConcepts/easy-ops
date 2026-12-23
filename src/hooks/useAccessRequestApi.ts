import { useCallback } from 'react'
import { useOrgApi } from './useOrgApi'

// Local shapes — the access_requests table and tenant_role enum were removed in
// the v2 schema. This dropped feature's UI is retained but its endpoints are not
// implemented server-side (the calls will 404 at runtime).
/** A pending access request row. Dropped in the v2 schema — kept for the retained UI, but the server endpoint 404s. */
export interface AccessRequestRow {
  id: string
  requester_name: string
  requester_email: string
  email_domain: string | null
  message: string | null
  status: string
  created_at: string
}
/** An org_members access tier. */
export type OrgRole = 'owner' | 'admin' | 'manager' | 'member'

/** Body for approving an access request and inviting the requester at a given role. */
export type ApproveAndInviteBody = {
  requestId: string
  email: string
  assignedRole?: OrgRole
}

/** Client for the (currently unimplemented) access-request review workflow. */
export function useAccessRequestApi() {
  const { fetchJson } = useOrgApi()

  const listRequests = useCallback(async (): Promise<AccessRequestRow[]> => {
    const data = await fetchJson<{ requests?: AccessRequestRow[] }>('/api/access-requests', {
      method: 'GET',
    })
    return data?.requests ?? []
  }, [fetchJson])

  const approveAndInvite = useCallback(
    async (body: ApproveAndInviteBody) => {
      return fetchJson<{ success: true }>('/api/access-requests/approve-and-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    },
    [fetchJson]
  )

  return { listRequests, approveAndInvite }
}
