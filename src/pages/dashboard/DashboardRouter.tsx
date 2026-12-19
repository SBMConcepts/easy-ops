import { useAuth } from '../../contexts/AuthContext'
import { DashboardLoader } from './DashboardLoader'
import AdminDashboard from './AdminDashboard'
import EmployeeDashboard from './EmployeeDashboard'
import ManagerDashboard from './ManagerDashboard'

const DashboardRouter = () => {
  const { user, isLoading } = useAuth()

  if (isLoading) return <DashboardLoader />

  switch (user?.role) {
    case 'owner':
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
