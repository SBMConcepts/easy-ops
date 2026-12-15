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

interface ApiFetchOptions extends RequestInit {
  /** Retained for call-site compatibility. Auth now rides in the session
   * cookie, so this no longer toggles a Bearer header. */
  requireAuth?: boolean
}

/** Fetch wrapper for the Express API: resolves `APP_BASE_URL`, sends the session cookie, and throws {@link ApiError} on non-2xx/204 responses. */
export function useOrgApi() {
  const apiFetch = useCallback(
    async <T = unknown>(path: string, options: ApiFetchOptions = {}): Promise<T> => {
      const { requireAuth: _requireAuth = true, headers, ...rest } = options
      const reqHeaders = new Headers(headers)

      if (rest.body && !(rest.body instanceof FormData) && !reqHeaders.has('Content-Type')) {
        reqHeaders.set('Content-Type', 'application/json')
      }

      const apiBase = (import.meta.env.VITE_API_URL?.trim() || '/api').replace(/\/$/, '')

      const response = await fetch(`${apiBase}/${path.replace(/^\//, '')}`, {
        ...rest,
        headers: reqHeaders,
        credentials: 'include',
      })

      if (response.status === 204) return null as T

      if (!response.ok) {
        let message = `${response.status} ${response.statusText}`
        try {
          const body = await response.json()
          message = (body?.error ?? body?.message ?? message) as string
          // Trial lapsed without a confirmed payment method: only billing stays reachable.
          if (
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

      return (await response.json()) as T
    },
    []
  )

  return { apiFetch }
}
