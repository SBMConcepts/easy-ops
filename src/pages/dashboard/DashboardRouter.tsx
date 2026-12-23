import React from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { DashboardLoader } from './DashboardLoader'
import AdminDashboard from './AdminDashboard'
import EmployeeDashboard from './EmployeeDashboard'
import ManagerDashboard from './ManagerDashboard'

export const DashboardRouter: React.FC = () => {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return <DashboardLoader />
  }

  const role = user?.role?.toLowerCase()

  switch (role) {
    case 'owner':
      return <AdminDashboard />
    case 'admin':
      return <AdminDashboard />
    case 'manager':
      return <ManagerDashboard />
    case 'member':
    default:
      return <EmployeeDashboard />
  }
}

export default DashboardRouter
