import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth, useAuthRole, type OrgRole } from '../contexts/AuthContext'
import { DashboardLoader } from '../pages/dashboard/DashboardLoader'

const LOGIN_PATH = '/login'
const ONBOARDING_PATH = '/app/onboarding'
const DEFAULT_APP_PATH = '/app'

interface ProtectedRouteProps {
  children: React.ReactNode
  allowedRoles?: OrgRole[]
  fallbackPath?: string
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  allowedRoles,
  fallbackPath = DEFAULT_APP_PATH,
}) => {
  const location = useLocation()
  const { isAuthenticated, isLoading, organization, user } = useAuth()
  const { isAdmin, role } = useAuthRole()

  if (isLoading) {
    return <DashboardLoader />
  }

  if (!isAuthenticated || !user || !organization?.auth0_org_id) {
    const returnTo = `${location.pathname}${location.search}${location.hash}`
    return (
      <Navigate
        to={`${LOGIN_PATH}?returnTo=${encodeURIComponent(returnTo)}`}
        replace
        state={{ from: location }}
      />
    )
  }
  if (organization?.status === 'provisioning' && location.pathname !== ONBOARDING_PATH) {
    return <Navigate to={ONBOARDING_PATH} replace />
  }

  if (allowedRoles && allowedRoles.length > 0 && (!role || !allowedRoles.includes(role as OrgRole)))
    return <Navigate to={fallbackPath} replace />

  return <>{children}</>
}

export default ProtectedRoute
