export interface SessionPayload {
  authenticated: boolean
  sub: string
  email: string | null
  org_id: string | null
  auth0_org_id: string | null
  org_status: string | null
  auth0_user_id: string | null
  role: string | null
}

export interface ApiFetchOptions extends RequestInit {
  /** Return null on 401 instead of throwing (ideal for /api/session checks). */
  allowUnauthorized?: boolean
  /** Redirect to /api/login on 401 in browser contexts when true. */
  redirectOnUnauthorized?: boolean
  /** Relative path to return to after Auth0 login (defaults to current path + search). */
  returnTo?: string
}

export async function apiFetch<T = unknown>(
  input: string,
  options: ApiFetchOptions = {}
): Promise<T | null> {
  const {
    allowUnauthorized = false,
    redirectOnUnauthorized = false,
    returnTo,
    headers,
    ...init
  } = options

  const response = await fetch(input, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...headers,
    },
    ...init,
  })

  if (response.status === 401) {
    if (redirectOnUnauthorized && typeof window !== 'undefined') {
      const currentRelative = `${window.location.pathname}${window.location.search}`
      const safeReturnTo =
        returnTo && returnTo.startsWith('/')
          ? returnTo
          : currentRelative.startsWith('/')
            ? currentRelative
            : '/app'
      const params = new URLSearchParams({ returnTo: safeReturnTo })
      window.location.assign(`/api/login?${params.toString()}`)
    }
    if (allowUnauthorized || redirectOnUnauthorized) {
      return null
    }
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => response.statusText)
    throw new Error(`Request to ${input} failed (${response.status}): ${bodyText}`)
  }

  if (response.status === 204) {
    return null
  }

  return (await response.json()) as T
}

export async function getSession(options?: {
  redirectOnUnauthorized?: boolean
  returnTo?: string
}): Promise<SessionPayload | null> {
  return apiFetch<SessionPayload>('/api/session', {
    method: 'GET',
    allowUnauthorized: true,
    redirectOnUnauthorized: options?.redirectOnUnauthorized ?? false,
    returnTo: options?.returnTo,
  })
}
