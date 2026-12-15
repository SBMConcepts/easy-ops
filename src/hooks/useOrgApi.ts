import { useCallback } from 'react'

/** An HTTP error surfaced by {@link useOrgApi}'s `apiFetch`, carrying the response status code. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
  get isRetryable(): boolean {
    return this.status >= 500 || this.status === 408 || this.status === 429
  }
}

export type UnauthorizedBehavior = 'throw' | 'null' | 'redirect'

interface ApiFetchOptions extends RequestInit {
  /** Retained for call-site compatibility. Auth now rides in the session
   * cookie, so this no longer toggles a Bearer header. */
  requireAuth?: boolean
  /**
   * Controls how `401 Unauthorized` is handled:
   * - `'throw'` (default): throws {@link ApiError}
   * - `'null'`: returns `null` cleanly (e.g. for unauthenticated `/session` checks)
   * - `'redirect'`: redirects to `/api/login?returnTo=...` in the browser and returns `null`
   */
  onUnauthorized?: UnauthorizedBehavior
  /** Optional relative return path used when `onUnauthorized` is `'redirect'`. */
  returnTo?: string
}

function getSafeReturnTo(returnTo?: string): string {
  if (returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
    return returnTo
  }
  if (typeof window !== 'undefined') {
    const current = `${window.location.pathname}${window.location.search}`
    if (current.startsWith('/') && !current.startsWith('//')) {
      return current
    }
  }
  return '/app'
}

function resolveApiBase(): string {
  const env = typeof import.meta !== 'undefined' ? import.meta.env : undefined
  const raw =
    env?.VITE_APP_BASE_URL?.trim() ||
    env?.VITE_API_BASE_URL?.trim() ||
    env?.APP_BASE_URL?.trim() ||
    '/api'
  return raw.replace(/\/$/, '')
}

/** Fetch wrapper for the Express API: resolves the API base URL, sends the session cookie, and throws {@link ApiError} on non-2xx/204 responses (unless configured otherwise for `401`). */
export function useOrgApi() {
  const apiFetch = useCallback(
    async <T = unknown>(path: string, options: ApiFetchOptions = {}): Promise<T | null> => {
      const {
        requireAuth: _requireAuth = true,
        onUnauthorized = 'throw',
        returnTo,
        headers,
        ...rest
      } = options
      const reqHeaders = new Headers(headers)

      if (rest.body && !(rest.body instanceof FormData) && !reqHeaders.has('Content-Type')) {
        reqHeaders.set('Content-Type', 'application/json')
      }

      const apiBase = resolveApiBase()

      const response = await fetch(`${apiBase}/${path.replace(/^\//, '')}`, {
        ...rest,
        headers: reqHeaders,
        credentials: 'include',
      })

      if (response.status === 204) return null

      if (response.status === 401 && onUnauthorized !== 'throw') {
        if (onUnauthorized === 'redirect' && typeof window !== 'undefined') {
          const params = new URLSearchParams({ returnTo: getSafeReturnTo(returnTo) })
          window.location.assign(`/api/login?${params.toString()}`)
        }
        return null
      }

      if (!response.ok) {
        let message = `${response.status} ${response.statusText}`
        try {
          const body = await response.json()
          message = (body?.error ?? body?.message ?? message) as string
          // Trial lapsed without a confirmed payment method: only billing stays reachable.
          if (
            typeof window !== 'undefined' &&
            response.status === 402 &&
            body?.code === 'billing_required' &&
            !window.location.pathname.startsWith('/app/workspace/billing')
          ) {
            window.location.assign('/app/workspace/billing')
          }
        } catch {
          /* Ignore JSON parsing errors */
        }
        throw new ApiError(response.status, message)
      }

      const text = await response.text()
      if (!text) return null
      return JSON.parse(text) as T
    },
    []
  )

  return { apiFetch }
}
