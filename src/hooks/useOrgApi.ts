import { useCallback, useMemo } from 'react'

export interface OrgApiOptions {
  orgId?: string | null
}

export interface SupabaseTokenResponse {
  access_token?: string
  token?: string
  expires_at?: number
}

export interface UseOrgApiResult {
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  fetchJson: <T>(input: RequestInfo | URL, init?: RequestInit) => Promise<T>
}

function readActiveOrgIdFromLocation(): string | null {
  if (typeof window === 'undefined') return null

  try {
    const params = new URLSearchParams(window.location.search)
    const queryOrg = params.get('org_id') || params.get('organization')
    if (queryOrg?.trim()) return queryOrg.trim()
  } catch {
    // Ignore malformed query strings
  }

  return null
}

export function useOrgApi(options?: OrgApiOptions): UseOrgApiResult {
  const explicitOrgId = options?.orgId?.trim() || null

  const apiFetch = useCallback(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers)

      if (!headers.has('Accept')) {
        headers.set('Accept', 'application/json')
      }

      const activeOrgId = explicitOrgId ?? readActiveOrgIdFromLocation()
      if (activeOrgId && !headers.has('X-Org-Id')) {
        headers.set('X-Org-Id', activeOrgId)
      }

      return fetch(input, {
        ...init,
        headers,
        credentials: init?.credentials ?? 'include',
      })
    },
    [explicitOrgId]
  )

  const fetchJson = useCallback(
    async <T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> => {
      const response = await apiFetch(input, init)
      if (!response.ok) {
        let message = `Request failed with status ${response.status}`
        try {
          const payload = (await response.json()) as { error?: string; message?: string }
          message = payload.error || payload.message || message
        } catch {
          // Non-JSON error body; keep status message
        }
        const err = new Error(message) as Error & { status?: number }
        err.status = response.status
        throw err
      }
      return (await response.json()) as T
    },
    [apiFetch]
  )

  return useMemo(() => ({ apiFetch, fetchJson }), [apiFetch, fetchJson])
}

export default useOrgApi
