import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth, useAuthRole, type OrgRole } from '../contexts/AuthContext'
import { DashboardLoader } from '../pages/dashboard/DashboardLoader'

const LOGIN_PATH = 'https://app.easyops.co.za/login'
const ONBOARDING_PATH = '/dashboard/onboarding'
const DEFAULT_APP_PATH = '/dashboard'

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
  const { isAuthenticated, isLoading } = useAuth()
  const { role } = useAuthRole()

  if (isLoading) {
    return <DashboardLoader />
  }

  if (!isAuthenticated) {
    const returnTo = `${location.pathname}${location.search}${location.hash}`
    return <Navigate to={`${LOGIN_PATH}?returnTo=${encodeURIComponent(returnTo)}`} replace />
  }

  if (location.pathname !== ONBOARDING_PATH) {
    return <Navigate to={ONBOARDING_PATH} replace />
  }

  if (allowedRoles && allowedRoles.length > 0 && !role) {
    return <Navigate to={fallbackPath} replace />
  }

  return <>{children}</>
}

export default ProtectedRoute
