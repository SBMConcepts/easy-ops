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

export const EmployeeDashboard: React.FC = () => {
  const {
    user,
    userDisplayName,
    organization,
    permissions,
    isLoading: isUserLoading,
  } = useCurrentUser()

  const { isReady: isDbReady, error: dbError, refreshToken } = useDatabase()

  const {
    sites,
    attendance,
    sitesQuery,
    attendanceQuery,
    clockInMutation,
    clockOutMutation,
    isLoading: isDataLoading,
    refetchAll,
  } = useOrgData()

  const [selectedSiteId, setSelectedSiteId] = useState<string>('')
  const [notes, setNotes] = useState<string>('')

  const activeSiteId = selectedSiteId || sites[0]?.id || ''

  const activeShift = useMemo<AttendanceRecord | undefined>(() => {
    if (!user) return undefined
    return attendance.find(
      (record) =>
        record.status === 'on_site' &&
        (record.user_id === user.id || record.user_id === user.auth0_user_id)
    )
  }, [attendance, user])

  const myHistory = useMemo<AttendanceRecord[]>(() => {
    if (!user) return []
    return attendance.filter(
      (record) => record.user_id === user.id || record.user_id === user.auth0_user_id
    )
  }, [attendance, user])

  const isClockingIn = clockInMutation.isPending
  const isClockingOut = clockOutMutation.isPending
  const mutationError =
    clockInMutation.error ||
    clockOutMutation.error ||
    attendanceQuery.error ||
    sitesQuery.error ||
    null

  const handleClockIn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeSiteId || activeShift) return
    await clockInMutation.mutateAsync({
      siteId: activeSiteId,
      notes: notes.trim() || undefined,
    })
    setNotes('')
  }

  const handleClockOut = async () => {
    if (!activeShift) return
    await clockOutMutation.mutateAsync({
      recordId: activeShift.id,
      notes: notes.trim() || undefined,
    })
    setNotes('')
  }

  if (isUserLoading || (!isDbReady && isDataLoading && attendance.length === 0)) {
    return (
      <DashboardLoader
        fullScreen={false}
        message="Loading Employee Attendance Portal..."
        sublabel={organization ? `Syncing ${organization.name}` : 'Verifying workspace session'}
      />
    )
  }

  return (
    <section className="space-y-6 p-6 text-slate-100">
      {/* Header */}
      <header className="flex flex-col gap-4 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Employee Attendance Portal</h1>
          <p className="text-sm text-slate-400">
            Welcome, <span className="font-medium text-slate-200">{userDisplayName}</span>
            {organization ? ` · ${organization.name}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refetchAll()}
          className="self-start rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-slate-800 sm:self-auto"
        >
          Refresh Shifts
        </button>
      </header>

      {/* Alerts */}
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

      {mutationError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200"
        >
          {mutationError instanceof Error ? mutationError.message : 'Unable to update attendance.'}
        </div>
      ) : null}

      {/* Shift Controls */}
      <form
        onSubmit={(e) => void handleClockIn(e)}
        className="grid grid-cols-1 gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5 md:grid-cols-3"
      >
        <div>
          <label
            htmlFor="employee-site"
            className="block text-xs uppercase tracking-wider text-slate-400"
          >
            Assigned Site
          </label>
          <select
            id="employee-site"
            value={activeSiteId}
            onChange={(e) => setSelectedSiteId(e.target.value)}
            disabled={Boolean(activeShift) || sites.length === 0}
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 disabled:opacity-60"
          >
            {sites.length === 0 ? (
              <option value="">No sites available</option>
            ) : (
              sites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.name} — {site.location}
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <label
            htmlFor="shift-notes"
            className="block text-xs uppercase tracking-wider text-slate-400"
          >
            Shift Notes (Optional)
          </label>
          <input
            id="shift-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Gate handover or site note..."
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          />
        </div>

        <div className="flex items-end gap-2">
          {activeShift ? (
            <button
              type="button"
              onClick={() => void handleClockOut()}
              disabled={isClockingOut || !permissions.canClockAttendance}
              className="w-full rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {isClockingOut ? 'Clocking Out...' : `Clock Out (${activeShift.site_name})`}
            </button>
          ) : (
            <button
              type="submit"
              disabled={isClockingIn || !activeSiteId || !permissions.canClockAttendance}
              className="w-full rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {isClockingIn ? 'Clocking In...' : 'Clock In'}
            </button>
          )}
        </div>
      </form>

      {/* Recent Shifts */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
        <table className="min-w-full divide-y divide-slate-800 text-left text-sm">
          <thead className="bg-slate-950/70 text-xs uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Site</th>
              <th className="px-4 py-3">Clock In</th>
              <th className="px-4 py-3">Clock Out</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Compliance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {myHistory.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  No shifts recorded yet for this organization.
                </td>
              </tr>
            ) : (
              myHistory.map((record) => (
                <tr key={record.id} className="hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-medium text-slate-100">{record.site_name}</td>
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

export default EmployeeDashboard
