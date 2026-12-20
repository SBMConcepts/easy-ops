import React, { useState } from 'react'
import { FileText, Download, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useOrgData } from '../hooks/useOrgData'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'
import type { AttendanceRecord } from './LiveAttendance'

function escapeCsvCell(value: unknown): string {
  const raw = value == null ? '' : String(value)
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return `"${neutralized.replace(/"/g, '""')}"`
}

function buildAttendanceCsv(records: AttendanceRecord[]): string {
  const headers = ['id', 'user_name', 'site_name', 'clock_in', 'clock_out', 'status']
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...records.map((rec) =>
      [
        rec.id,
        rec.user_name ?? rec.user_id ?? '',
        rec.site_name ?? rec.site_id ?? '',
        rec.clock_in,
        rec.clock_out ?? '',
        rec.status ?? (rec.clock_out ? 'completed' : 'on_site'),
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ]
  return lines.join('\n')
}

export const ReportsPage: React.FC = () => {
  const { attendance, isLoadingAttendance } = useOrgData() as {
    attendance?: AttendanceRecord[]
    isLoadingAttendance?: boolean
  }
  const { organization, isAuthenticated } = useAuth()
  const orgId = organization?.auth0_org_id ?? null
  const { apiFetch } = useOrgApi({ orgId })

  const [isDownloading, setIsDownloading] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const records = Array.isArray(attendance) ? attendance : []
  const completedCount = records.filter((rec) => Boolean(rec.clock_out)).length
  const activeCount = records.length - completedCount

  const triggerDownload = (blob: Blob, filename: string) => {
    const objectUrl = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = objectUrl
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(objectUrl)
  }

  const handleDownloadAuditReport = async () => {
    setErrorMessage(null)
    setStatusMessage(null)

    if (!isAuthenticated || !orgId) {
      setErrorMessage('Sign in with an active organization before exporting audit reports.')
      return
    }

    setIsDownloading(true)
    const dateStamp = new Date().toISOString().slice(0, 10)
    const fallbackFilename = `easyops-audit-report-${dateStamp}.csv`

    try {
      const response = await apiFetch('/api/reports/attendance?format=csv', {
        method: 'GET',
        cache: 'no-store',
      })

      if (response.ok) {
        const blob = await response.blob()
        const disposition = response.headers.get('Content-Disposition')
        const match = /filename\*?=(?:UTF-8''|")?([^";]+)"?/i.exec(disposition ?? '')
        const filename = match?.[1] ? decodeURIComponent(match[1]) : fallbackFilename
        triggerDownload(blob, filename)
        setStatusMessage(`Exported ${filename} from server audit log.`)
        return
      }

      if (response.status === 401 || response.status === 402 || response.status === 403) {
        let message = `Audit export blocked (${response.status}).`
        try {
          const payload = (await response.json()) as { error?: string; message?: string }
          message = payload.error || payload.message || message
        } catch {
          // Non-JSON error response
        }
        throw new Error(message)
      }

      // Fallback to client-side snapshot when dedicated report endpoint isn't mounted yet
      const csv = buildAttendanceCsv(records)
      triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), fallbackFilename)
      setStatusMessage(`Exported ${fallbackFilename} from current shift records.`)
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to export timesheet audit report.'
      )
    } finally {
      setIsDownloading(false)
    }
  }

  return (
    <section className="space-y-6 text-slate-100">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-emerald-400">
            <FileText className="h-3.5 w-3.5" />
            Statutory Exports
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Timesheet &amp; Shift Audit Reports
          </h1>
          <p className="text-sm text-slate-400">
            Exportable audit logs for Department of Employment and Labour inspections.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleDownloadAuditReport()}
          disabled={isDownloading || Boolean(isLoadingAttendance)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isDownloading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          {isDownloading ? 'Preparing CSV…' : 'Export Audit CSV'}
        </button>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs text-slate-400">Total Logged Shift Records</p>
          <p className="mt-1 text-3xl font-semibold text-slate-100">
            {isLoadingAttendance ? '…' : records.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs text-slate-400">Active Shifts</p>
          <p className="mt-1 text-3xl font-semibold text-emerald-300">
            {isLoadingAttendance ? '…' : activeCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-xs text-slate-400">Completed Shifts</p>
          <p className="mt-1 text-3xl font-semibold text-slate-200">
            {isLoadingAttendance ? '…' : completedCount}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-100">Verification Notice</h2>
        <p className="text-sm text-slate-400">
          All attendance entries for{' '}
          <span className="text-slate-200">{organization?.name ?? 'your organization'}</span> are
          cryptographically stamped for statutory verification.
        </p>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && !errorMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>
    </section>
  )
}

export default ReportsPage
