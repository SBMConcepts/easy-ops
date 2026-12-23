import { useAttendanceRecords } from '../../hooks/useOrgData'
import { UsersRound } from 'lucide-react'
import { DashboardLoader } from './DashboardLoader'
import '../../styles/dashboard.css'

const SupervisorDashboard = () => {
  const { data: records = [], isLoading, isError } = useAttendanceRecords()

  if (isLoading) return <DashboardLoader />

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <h1 className="dashboard-header__title">Supervisor Terminal</h1>
        <p className="dashboard-header__subtitle">On-site tracking and team verification.</p>
      </header>

      {isError && (
        <p role="alert" className="text-sm text-destructive mt-4">
          Failed to load team records. Please refresh and try again.
        </p>
      )}

      <div className="dashboard-card mt-6">
        <div className="dashboard-card__header">
          <h2 className="dashboard-card__title">
            <UsersRound className="dashboard-card__icon text-dashboard-primary" />
            Team Members
          </h2>
        </div>
        <div className="dashboard-card__content">
          <div className="dashboard-list">
            {records.map((rec) => (
              <div key={rec.id} className="dashboard-list__row">
                <div>
                  <p className="font-medium">{rec.user_name}</p>
                  <p className="text-xs text-muted-foreground">{rec.site_name}</p>
                </div>
                <div className="text-right">
                  <span className="text-xs capitalize">{rec.status.replaceAll('_', ' ')}</span>
                  <p className="text-xs text-muted-foreground">
                    {new Date(rec.clock_in).toLocaleString('en-ZA', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </p>
                </div>
              </div>
            ))}
            {records.length === 0 && !isError && (
              <p className="dashboard-list__empty">No team records verified today.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export default SupervisorDashboard
