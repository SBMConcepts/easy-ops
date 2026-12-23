import { useCallback, useMemo } from 'react'
import { useAuth } from '../contexts/AuthContext'

const APP_URL = (import.meta.env.VITE_APP_URL || 'https://app.easyops.co.za')
  .trim()
  .replace(/\/+$/, '')

function resolveApiInput(input: RequestInfo | URL): RequestInfo | URL {
  if (typeof input !== 'string') return input
  if (/^https?:\/\//i.test(input)) return input

  const normalizedPath = input.startsWith('/') ? input : `/${input}`
  if (normalizedPath === '/api' || normalizedPath.startsWith('/api/')) {
    return `${APP_URL}${normalizedPath}`
  }
  return `${APP_URL}/api${normalizedPath}`
}

export interface OrgApiOptions {
  orgId?: string | null
}

export interface SupabaseTokenResponse {
  access_token?: string
  token?: string
  expires_at?: number
}

export interface ApiError extends Error {
  status?: number
}

export interface UseOrgApiResult {
  orgId: string | null
  baseUrl: string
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
  const { organization } = useAuth() as {
    organization?: { id?: string; auth0_org_id?: string | null } | null
  }

  const contextOrgId = organization?.auth0_org_id?.trim() || organization?.id?.trim() || null
  const activeOrgId = options?.orgId?.trim() || contextOrgId || readActiveOrgIdFromLocation()

  const apiFetch = useCallback(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers)

      if (!headers.has('Accept')) {
        headers.set('Accept', 'application/json')
      }

      if (
        init?.body !== undefined &&
        init?.body !== null &&
        !(init.body instanceof FormData) &&
        !headers.has('Content-Type')
      ) {
        headers.set('Content-Type', 'application/json')
      }

      if (activeOrgId && !headers.has('X-Org-Id')) {
        headers.set('X-Org-Id', activeOrgId)
      }

      return fetch(resolveApiInput(input), {
        ...init,
        headers,
        credentials: init?.credentials ?? 'include',
      })
    },
    [activeOrgId]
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
        const err: ApiError = new Error(message)
        err.status = response.status
        throw err
      }

      if (response.status === 204) {
        return undefined as T
      }

      return (await response.json()) as T
    },
    [apiFetch]
  )

  return useMemo(
    () => ({
      orgId: activeOrgId,
      baseUrl: `${APP_URL}/api`,
      apiFetch,
      fetchJson,
    }),
    [activeOrgId, apiFetch, fetchJson]
  )
}

export default useOrgApi
