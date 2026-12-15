import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth, useAuthRole, type OrgRole } from '../contexts/AuthContext'
import { DashboardLoader } from '../pages/dashboard/DashboardLoader'

interface ProtectedRouteProps {
  children: React.ReactNode
  allowedRoles?: OrgRole[]
}

const ProtectedRoute = ({ children, allowedRoles }: ProtectedRouteProps) => {
  const { isAuthenticated, isLoading, organization, user } = useAuth()
  const { isAdmin } = useAuthRole()
  const location = useLocation()

  const loginPath = '/login'
  const onboardingPath = '/app/onboarding'
  const appPath = '/app'

  if (isLoading) return <DashboardLoader />

  if (!isAuthenticated || !user || !organization?.auth0_org_id) {
    return <Navigate to={loginPath} replace state={{ from: location }} />
  }

  const needsOnboarding =
    isAdmin && organization.status === 'provisioning' && location.pathname !== onboardingPath

  if (needsOnboarding) {
    return <Navigate to={onboardingPath} replace />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={appPath} replace />
  }

  return <>{children}</>
}

export default ProtectedRoute
