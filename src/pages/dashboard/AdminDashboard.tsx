import React, { useMemo, useState } from 'react'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { useOrgData, type AttendanceRecord } from '../../hooks/useOrgData'
import { useDatabase } from '../../contexts/DatabaseContext'
import { DashboardLoader } from '../../pages/dashboard/DashboardLoader'

function formatTimestamp(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-ZA', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

export const AdminDashboard: React.FC = () => {
  const {
    userDisplayName,
    organization,
    role,
    permissions,
    isLoading: isUserLoading,
  } = useCurrentUser()

  const { isReady: isDbReady, error: dbError, refreshToken } = useDatabase()

  const [selectedSite, setSelectedSite] = useState<string>('')
  const [onlyOvertimeFlagged, setOnlyOvertimeFlagged] = useState<boolean>(false)

  const {
    attendance,
    sites,
    members,
    attendanceQuery,
    sitesQuery,
    membersQuery,
    isLoading: isDataLoading,
    refetchAll,
  } = useOrgData(selectedSite || undefined)

  const filteredAttendance = useMemo<AttendanceRecord[]>(() => {
    if (!onlyOvertimeFlagged) return attendance
    return attendance.filter((record) => record.bcea_overtime_flag)
  }, [attendance, onlyOvertimeFlagged])

  const activeWorkersCount = useMemo(
    () => attendance.filter((record) => record.status === 'on_site').length,
    [attendance]
  )

  const overtimeFlagsCount = useMemo(
    () => attendance.filter((record) => record.bcea_overtime_flag).length,
    [attendance]
  )

  const queryError = attendanceQuery.error || sitesQuery.error || membersQuery.error || null

  if (isUserLoading || (isDbReady && isDataLoading && attendance.length === 0)) {
    return (
      <DashboardLoader
        fullScreen={false}
        message="Loading EasyOps Admin Dashboard..."
        sublabel={organization ? `Syncing ${organization.name}` : 'Verifying workspace session'}
      />
    )
  }

  return (
    <section className="space-y-6 p-6 text-slate-100">
      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {organization?.name ?? 'EasyOps'} Admin Overview
          </h1>
          <p className="text-sm text-slate-400">
            Signed in as <span className="text-slate-200">{userDisplayName}</span> · Role:{' '}
            <span className="uppercase text-emerald-400">{role}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void refetchAll()}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Refresh Data
          </button>
          {permissions.canManageBilling ? (
            <a
              href="/dashboard/billing"
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-medium text-slate-950 hover:bg-emerald-400"
            >
              Billing
            </a>
          ) : null}
        </div>
      </header>

      {/* Database / API Banners */}
      {dbError ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-sm text-amber-200"
        >
          <span>Database session warning: {dbError}</span>
          <button
            type="button"
            onClick={() => void refreshToken()}
            className="rounded-md bg-amber-400/20 px-2.5 py-1 text-xs font-medium text-amber-100 hover:bg-amber-400/30"
          >
            Retry Token
          </button>
        </div>
      ) : null}

      {queryError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
        >
          Failed to load workspace data:{' '}
          {queryError instanceof Error ? queryError.message : 'Unexpected error'}
        </div>
      ) : null}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs uppercase tracking-wider text-slate-400">On Site Now</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-400">{activeWorkersCount}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs uppercase tracking-wider text-slate-400">Sites</p>
          <p className="mt-1 text-2xl font-semibold">{sites.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs uppercase tracking-wider text-slate-400">Team Members</p>
          <p className="mt-1 text-2xl font-semibold">{members.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs uppercase tracking-wider text-slate-400">BCEA Overtime Flags</p>
          <p className="mt-1 text-2xl font-semibold text-amber-400">{overtimeFlagsCount}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="site-filter" className="text-sm text-slate-300">
            Site
          </label>
          <select
            id="site-filter"
            value={selectedSite}
            onChange={(e) => setSelectedSite(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
          >
            <option value="">All Sites</option>
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name} ({site.active_workers_count})
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={onlyOvertimeFlagged}
              onChange={(e) => setOnlyOvertimeFlagged(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-emerald-500"
            />
            BCEA overtime only
          </label>
        </div>

        {permissions.canManageUsers ? (
          <span className="text-xs text-slate-400">
            User management enabled for {organization?.slug ?? 'organization'}
          </span>
        ) : null}
      </div>

      {/* Attendance Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
        <table className="min-w-full divide-y divide-slate-800 text-left text-sm">
          <thead className="bg-slate-950/70 text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Worker</th>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Clock In</th>
              <th className="px-4 py-3">Clock Out</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Compliance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {filteredAttendance.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No attendance records match the current filter.
                </td>
              </tr>
            ) : (
              filteredAttendance.map((record) => (
                <tr key={record.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-medium text-slate-100">{record.user_name}</td>
                  <td className="px-4 py-3 text-slate-300">{record.site_name}</td>
                  <td className="px-4 py-3 text-slate-300">{formatTimestamp(record.clock_in)}</td>
                  <td className="px-4 py-3 text-slate-300">{formatTimestamp(record.clock_out)}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-200">
                      {record.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {record.bcea_overtime_flag ? (
                      <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                        BCEA Flagged
                      </span>
                    ) : (
                      <span className="text-xs text-emerald-400">OK</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default AdminDashboard
