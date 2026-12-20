import React from 'react'
import { Users, Clock, AlertCircle, RefreshCw } from 'lucide-react'
import { useOrgData } from '../hooks/useOrgData'
import { useAuth } from '../contexts/AuthContext'

export interface AttendanceRecord {
  id: string
  user_id?: string
  user_name?: string | null
  site_id?: string
  site_name?: string | null
  clock_in: string
  clock_out?: string | null
  status?: 'on_site' | 'break' | 'completed' | string
}

function formatTimeZA(isoString: string): string {
  const parsed = new Date(isoString)
  if (Number.isNaN(parsed.getTime())) {
    return '—'
  }
  return parsed.toLocaleTimeString('en-ZA', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export const LiveAttendancePage: React.FC = () => {
  const { attendance, isLoadingAttendance, isAttendanceError, refetchAttendance } =
    useOrgData() as unknown as {
      attendance: AttendanceRecord[]
      isLoadingAttendance: boolean
      isAttendanceError: boolean
      refetchAttendance?: () => Promise<unknown> | void
    }
  const { organization } = useAuth()

  const records = Array.isArray(attendance) ? attendance : []
  const activeCount = records.filter((rec) => !rec.clock_out).length

  return (
    <section className="space-y-6 text-slate-100">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Field Operations
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Live Shift Register</h1>
          <p className="text-sm text-slate-400">
            Real-time tracking of active workers across operational sites for{' '}
            <span className="text-slate-200">{organization?.name ?? 'your organization'}</span>.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3.5 py-2 text-sm">
            <Users className="h-4 w-4 text-emerald-400" />
            <span className="font-semibold">{activeCount}</span>
            <span className="text-slate-400">On Site</span>
          </div>

          {refetchAttendance && (
            <button
              type="button"
              onClick={() => void refetchAttendance()}
              disabled={isLoadingAttendance}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isLoadingAttendance ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
        </div>
      </header>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
        {isLoadingAttendance ? (
          <div className="flex items-center gap-2.5 p-6 text-sm text-slate-300">
            <Clock className="h-4 w-4 animate-spin text-emerald-400" />
            Syncing live shift records…
          </div>
        ) : isAttendanceError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-6 text-sm text-red-200 bg-red-950/30"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-400" />
            <div>
              <p className="font-medium">Unable to load live shift records</p>
              <p className="text-xs text-red-300/80 mt-0.5">
                Verify your organization session or subscription status and try again.
              </p>
            </div>
          </div>
        ) : records.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No active clock-ins recorded for this organization right now.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-slate-950/50 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Site</th>
                  <th className="px-4 py-3">Clock In</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {records.map((rec) => {
                  const isOnSite = !rec.clock_out && rec.status !== 'completed'
                  return (
                    <tr key={rec.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-medium text-slate-100">
                        {rec.user_name || rec.user_id || 'Unknown Worker'}
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {rec.site_name || rec.site_id || 'Unassigned Site'}
                      </td>
                      <td className="px-4 py-3 text-slate-300 tabular-nums">
                        {formatTimeZA(rec.clock_in)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            isOnSite
                              ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                              : 'border-slate-700 bg-slate-800 text-slate-300'
                          }`}
                        >
                          {isOnSite ? 'On Site' : 'Completed'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}

export default LiveAttendancePage
