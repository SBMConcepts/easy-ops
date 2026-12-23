import React from 'react'
import { useAuth, useAuthRole } from '../../contexts/AuthContext'
import { DashboardLoader } from './DashboardLoader'
import AdminDashboard from './AdminDashboard'
import EmployeeDashboard from './EmployeeDashboard'
import ManagerDashboard from './ManagerDashboard'

export const DashboardRouter: React.FC = () => {
  const { isLoading } = useAuth()
  const { isOwner, isAdmin, isManager } = useAuthRole()

  if (isLoading) {
    return <DashboardLoader />
  }

  if (isOwner || isAdmin) {
    return <AdminDashboard />
  }

  if (isManager) {
    return <ManagerDashboard />
  }

  return <EmployeeDashboard />
}

export default DashboardRouter
