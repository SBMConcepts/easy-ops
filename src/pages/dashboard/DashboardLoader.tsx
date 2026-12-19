/* eslint-disable react-refresh/only-export-components */
import React from 'react'
import { Badge } from '../../components/ui/badge'

// Attendance status is derived client-side (org_attendance stores hours, not a
// status enum). Kept as a union for the badge colour lookup.
export type AttendanceStatus = 'present' | 'late' | 'absent' | 'leave' | 'holiday'

export const STATUS_COLORS: Record<AttendanceStatus, string> = {
  present: 'bg-secondary/10 text-secondary border-secondary/20',
  late: 'bg-accent/10 text-accent-foreground border-accent/20',
  absent: 'bg-destructive/10 text-destructive border-destructive/20',
  leave: 'bg-muted text-muted-foreground border-muted',
  holiday: 'bg-muted text-muted-foreground border-muted',
}

const KNOWN_STATUSES = new Set<string>(Object.keys(STATUS_COLORS))

function formatTime(isoString?: string | null): string | null {
  if (!isoString) return null
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })
}

/** Centered spinner shown while a dashboard is loading its data. */
export const DashboardLoader = () => (
  <div
    role="status"
    aria-label="Loading dashboard"
    className="flex items-center justify-center min-h-100"
  >
    <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
  </div>
)

export interface AttendanceItemProps {
  fullName?: string
  metaText: string // e.g. "Clock-in · Site Name"
  clockIn?: string | null
  clockOut?: string | null
  status: AttendanceStatus | (string & {})
  hoursWorked?: string | number | null
}

/** A single attendance list row, showing name, meta text, clock in/out times, and status badge. */
export const AttendanceRow: React.FC<AttendanceItemProps> = ({
  fullName,
  metaText,
  clockIn,
  clockOut,
  status,
  hoursWorked,
}) => {
  const formattedIn = formatTime(clockIn) ?? '—'
  const formattedOut = clockOut ? (formatTime(clockOut) ?? '—') : null
  const badgeClass = KNOWN_STATUSES.has(status) ? STATUS_COLORS[status as AttendanceStatus] : ''

  return (
    <div className="flex justify-between items-center py-3 border-b border-border last:border-0 hover:bg-muted/5 transition-colors px-2 rounded-md">
      <div className="space-y-1 min-w-0">
        <p className="font-medium text-sm text-foreground truncate">{fullName || '—'}</p>
        <p className="text-xs text-muted-foreground truncate">{metaText}</p>
      </div>
      <div className="flex items-center gap-4 shrink-0">
        <span className="text-xs font-mono text-muted-foreground">
          {formattedIn}
          {clockOut !== undefined && ` — ${formattedOut ?? '...'}`}
        </span>
        {hoursWorked !== undefined && hoursWorked !== null && hoursWorked !== '' && (
          <span className="text-xs font-medium text-foreground">{hoursWorked}h</span>
        )}
        <Badge variant="outline" className={`capitalize text-xs ${badgeClass}`}>
          {status.replaceAll('_', ' ')}
        </Badge>
      </div>
    </div>
  )
}
