import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth, useAuthRole, type OrgRole } from '../contexts/AuthContext'
import { DashboardLoader } from '../pages/dashboard/DashboardLoader'

const LOGIN_PATH = '/login'
const ONBOARDING_PATH = '/app/onboarding'
const DEFAULT_APP_PATH = '/app' // Ensure this matches your router's authenticated root (e.g. /dashboard)

interface ProtectedRouteProps {
  children: React.ReactNode
  allowedRoles?: OrgRole[]
  fallbackPath?: string
}

const ProtectedRoute = ({
  children,
  allowedRoles,
  fallbackPath = DEFAULT_APP_PATH,
}: ProtectedRouteProps) => {
  const { isAuthenticated, isLoading, organization, user } = useAuth()
  const { isAdmin } = useAuthRole()
  const location = useLocation()

  if (isLoading) {
    return <DashboardLoader />
  }

  if (!isAuthenticated || !user || !organization?.auth0_org_id) {
    return <Navigate to={LOGIN_PATH} replace state={{ from: location }} />
  }

  const normalizedPath = location.pathname.replace(/\/+$/, '') || '/'
  const needsOnboarding =
    isAdmin && organization.status === 'provisioning' && normalizedPath !== ONBOARDING_PATH

  if (needsOnboarding) {
    return <Navigate to={ONBOARDING_PATH} replace state={{ from: location }} />
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return <Navigate to={fallbackPath} replace />
  }

  return <>{children}</>
}

export default ProtectedRoute
