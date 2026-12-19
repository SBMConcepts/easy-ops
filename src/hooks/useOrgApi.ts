import { useCallback } from 'react'

/** An HTTP error surfaced by {@link useOrgApi}'s `apiFetch`, carrying the response status code. */
export class ApiError extends Error {
  public readonly status: number
  public readonly data?: unknown

  constructor(status: number, message: string, data?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }

  get isRetryable(): boolean {
    return this.status >= 500 || this.status === 408 || this.status === 429
  }
}

export type UnauthorizedBehavior = 'throw' | 'null' | 'redirect'

export interface SupabaseTokenResponse {
  token: string
  expires_at?: number
}

export interface ApiFetchOptions extends RequestInit {
  /** Retained for call-site compatibility. Auth rides in the session cookie. */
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
  /** Request timeout in milliseconds before aborting (default: 15000). */
  timeoutMs?: number
}

const DEFAULT_RETURN_TO = '/dashboard'
const BILLING_PATH = '/dashboard/billing'
const DEFAULT_TIMEOUT_MS = 15_000

function getSafeReturnTo(returnTo?: string): string {
  if (
    returnTo &&
    returnTo.startsWith('/') &&
    !returnTo.startsWith('//') &&
    !returnTo.includes(':\\')
  ) {
    return returnTo
  }
  if (typeof window !== 'undefined') {
    const current = `${window.location.pathname}${window.location.search}`
    if (current.startsWith('/') && !current.startsWith('//') && !current.includes(':\\')) {
      return current
    }
  }
  return DEFAULT_RETURN_TO
}

function resolveApiBase(): string {
  const env = typeof import.meta !== 'undefined' ? import.meta.env : undefined
  const raw =
    env?.VITE_APP_BASE_URL?.trim() ||
    env?.VITE_API_BASE_URL?.trim() ||
    env?.VITE_APP_URL?.trim() ||
    '/api'
  const trimmed = raw.replace(/\/+$/, '')
  return trimmed.endsWith('/api') ? trimmed : `${trimmed}/api`
}

function joinApiUrl(apiBase: string, path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  if (apiBase.endsWith('/api') && normalizedPath.startsWith('/api/')) {
    return `${apiBase}${normalizedPath.slice(4)}`
  }
  return `${apiBase}${normalizedPath}`
}

function resolveLoginUrl(apiBase: string, returnTo: string): string {
  const params = new URLSearchParams({ returnTo })
  if (/^https?:\/\//i.test(apiBase)) {
    const origin = apiBase.replace(/\/api$/, '')
    return `${origin}/api/login?${params.toString()}`
  }
  return `/api/login?${params.toString()}`
}

function createRequestSignal(
  callerSignal: AbortSignal | null | undefined,
  timeoutMs: number
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController()
  const timerId = window.setTimeout(() => controller.abort(), timeoutMs)

  const onCallerAbort = () => controller.abort()
  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort()
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true })
    }
  }

  const cleanup = () => {
    window.clearTimeout(timerId)
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort)
    }
  }

  return { signal: controller.signal, cleanup }
}

/**
 * Memoized API fetcher with cookie credentials, timeout handling,
 * normalized `/api` routing, and Supabase token exchange.
 */
export function useOrgApi() {
  const apiFetch = useCallback(
    async <T = unknown>(path: string, options: ApiFetchOptions = {}): Promise<T | null> => {
      const {
        requireAuth: _requireAuth = true,
        onUnauthorized = 'throw',
        returnTo,
        timeoutMs = DEFAULT_TIMEOUT_MS,
        headers,
        signal: callerSignal,
        ...rest
      } = options

      const reqHeaders = new Headers(headers)
      if (rest.body && !(rest.body instanceof FormData) && !reqHeaders.has('Content-Type')) {
        reqHeaders.set('Content-Type', 'application/json')
      }

      const apiBase = resolveApiBase()
      const url = joinApiUrl(apiBase, path)
      const { signal, cleanup } = createRequestSignal(callerSignal, timeoutMs)

      let response: Response
      try {
        response = await fetch(url, {
          ...rest,
          headers: reqHeaders,
          credentials: 'include',
          signal,
        })
      } finally {
        cleanup()
      }

      if (response.status === 204) return null

      if (response.status === 401 && onUnauthorized !== 'throw') {
        if (onUnauthorized === 'redirect' && typeof window !== 'undefined') {
          const safeReturnTo = getSafeReturnTo(returnTo)
          window.location.assign(resolveLoginUrl(apiBase, safeReturnTo))
        }
        return null
      }

      const rawText = await response.text()
      let parsedBody: { error?: string; message?: string; code?: string } | null = null

      if (rawText) {
        try {
          parsedBody = JSON.parse(rawText) as {
            error?: string
            message?: string
            code?: string
          }
        } catch {
          parsedBody = null
        }
      }

      if (!response.ok) {
        const fallbackMessage = `${response.status} ${response.statusText}`
        const message =
          parsedBody?.error ??
          parsedBody?.message ??
          (rawText ? rawText.slice(0, 300) : fallbackMessage)

        // Trial lapsed without a confirmed payment method: keep billing reachable.
        if (
          typeof window !== 'undefined' &&
          response.status === 402 &&
          parsedBody?.code === 'billing_required' &&
          !window.location.pathname.startsWith(BILLING_PATH)
        ) {
          window.location.assign(BILLING_PATH)
        }

        throw new ApiError(response.status, message, parsedBody ?? (rawText || undefined))
      }

      if (!rawText) return null
      return (parsedBody ?? JSON.parse(rawText)) as T
    },
    []
  )

  const fetchSupabaseToken = useCallback(
    async (orgId?: string | null): Promise<SupabaseTokenResponse> => {
      const query = orgId ? `?orgId=${encodeURIComponent(orgId)}` : ''
      const data = await apiFetch<SupabaseTokenResponse>(`/auth/supabase-token${query}`, {
        method: 'GET',
        onUnauthorized: 'throw',
      })
      if (!data?.token) {
        throw new ApiError(500, 'Backend did not return a Supabase session token.')
      }
      return data
    },
    [apiFetch]
  )

  return { apiFetch, fetchSupabaseToken }
}
