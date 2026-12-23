import React, { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth, useAuthRole } from '../../contexts/AuthContext'

const APP_URL = (import.meta.env.VITE_APP_URL || 'https://app.easyops.co.za')
  .trim()
  .replace(/\/+$/, '')
const LOGIN_PATH = `${APP_URL}/login`
const PROFILE_PATH = '/settings/profile'

function resolveRedirectUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path
  }
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${APP_URL}${normalized}`
}

/**
 * Route guard for nested admin/owner routes: redirects unauthenticated users
 * to /login with returnTo, sends non-admin roles to /settings/profile,
 * and renders <Outlet /> when authorized.
 */
export function AdminRoute(): React.ReactElement {
  const location = useLocation()
  const { user, isAuthenticated, isLoading } = useAuth()
  const { isAdmin } = useAuthRole()

  const isUnauthenticated = !isAuthenticated || !user
  const isUnauthorizedRole = Boolean(user && !isAdmin)

  useEffect(() => {
    if (isLoading) return

    if (isUnauthenticated) {
      const returnTo = `${location.pathname}${location.search}${location.hash}` || '/app'
      const targetUrl = `${LOGIN_PATH}?returnTo=${encodeURIComponent(returnTo)}`
      if (window.location.href !== targetUrl) {
        window.location.replace(targetUrl)
      }
      return
    }

    if (isUnauthorizedRole) {
      const targetUrl = resolveRedirectUrl(PROFILE_PATH)
      if (window.location.href !== targetUrl) {
        window.location.replace(targetUrl)
      }
    }
  }, [
    isLoading,
    isUnauthenticated,
    isUnauthorizedRole,
    location.pathname,
    location.search,
    location.hash,
  ])

  if (isLoading || isUnauthenticated || isUnauthorizedRole) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="animate-spin h-8 w-8 text-blue-500" />
      </div>
    )
  }

  return <Outlet />
}

export default AdminRoute
