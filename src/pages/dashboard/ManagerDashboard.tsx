import { useAttendanceRecords } from '../../hooks/useOrgData'
import { BarChart3 } from 'lucide-react'
import { DashboardLoader, AttendanceRow, formatAttendanceRowProps } from './DashboardLoader'
import '../../styles/dashboard.css'

const ManagerDashboard = () => {
  const { data: records = [], isLoading, isError } = useAttendanceRecords()

  if (isLoading) return <DashboardLoader />

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <h1 className="dashboard-header__title">Manager Dashboard</h1>
        <p className="dashboard-header__subtitle">Workforce monitoring and operational insights.</p>
      </header>

      {isError && (
        <p role="alert" className="text-sm text-destructive mt-4">
          Failed to load attendance records. Please refresh and try again.
        </p>
      )}

      <div className="dashboard-card mt-6">
        <div className="dashboard-card__header">
          <h2 className="dashboard-card__title">
            <BarChart3 className="dashboard-card__icon text-dashboard-secondary" />
            Attendance Overview
          </h2>
        </div>
        <div className="dashboard-card__content">
          <div className="dashboard-list">
            {records.map((rec) => (
              <AttendanceRow key={rec.id} {...formatAttendanceRowProps(rec)} />
            ))}
            {records.length === 0 && !isError && (
              <p className="dashboard-list__empty">No attendance records today.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default ManagerDashboard
