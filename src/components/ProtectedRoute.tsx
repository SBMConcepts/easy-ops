import React, { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth, useAuthRole, type OrgRole } from '../contexts/AuthContext'
import { DashboardLoader } from '../pages/dashboard/DashboardLoader'

const APP_URL = (import.meta.env.VITE_APP_URL || 'https://app.easyops.co.za')
  .trim()
  .replace(/\/+$/, '')
const LOGIN_PATH = `${APP_URL}/login`
const ONBOARDING_PATH = '/app/onboarding'
const DEFAULT_APP_PATH = '/app'

interface ProtectedRouteProps {
  children: React.ReactNode
  allowedRoles?: OrgRole[]
  fallbackPath?: string
}

function resolveRedirectUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path
  }
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${APP_URL}${normalized}`
}

/**
 * Enforces authentication, onboarding status, and role hierarchy authorization.
 * Uses window.location.replace to prevent React Router external navigation errors.
 */
export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  allowedRoles,
  fallbackPath = DEFAULT_APP_PATH,
}) => {
  const location = useLocation()
  const { isAuthenticated, isLoading, organization, user } = useAuth()
  const { hasMinRole } = useAuthRole()

  const isUnauthenticated = !isAuthenticated || !user
  const needsOnboarding =
    Boolean(user) &&
    (organization?.status === 'provisioning' ||
      user?.status === 'pending_onboarding' ||
      !organization?.auth0_org_id) &&
    location.pathname !== ONBOARDING_PATH

  const isUnauthorizedRole = Boolean(
    user &&
    allowedRoles &&
    allowedRoles.length > 0 &&
    !allowedRoles.some((requiredRole) => hasMinRole(requiredRole))
  )

  useEffect(() => {
    if (isLoading) return

    if (isUnauthenticated) {
      const returnTo = `${location.pathname}${location.search}${location.hash}` || DEFAULT_APP_PATH
      const targetUrl = `${LOGIN_PATH}?returnTo=${encodeURIComponent(returnTo)}`
      if (window.location.href !== targetUrl) {
        window.location.replace(targetUrl)
      }
      return
    }

    if (needsOnboarding) {
      const targetUrl = resolveRedirectUrl(ONBOARDING_PATH)
      if (window.location.href !== targetUrl) {
        window.location.replace(targetUrl)
      }
      return
    }

    if (isUnauthorizedRole) {
      const targetUrl = resolveRedirectUrl(fallbackPath)
      if (window.location.href !== targetUrl) {
        window.location.replace(targetUrl)
      }
    }
  }, [
    isLoading,
    isUnauthenticated,
    needsOnboarding,
    isUnauthorizedRole,
    location.pathname,
    location.search,
    location.hash,
    fallbackPath,
  ])

  if (isLoading || isUnauthenticated || needsOnboarding || isUnauthorizedRole) {
    return <DashboardLoader />
  }

  return <>{children}</>
}

export default ProtectedRoute
