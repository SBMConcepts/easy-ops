import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../contexts/AuthContext'
import { useOrgApi } from './useOrgApi'
import type { Database } from '../integrations/supabase/types'

export type AttendanceRow = Database['public']['Tables']['org_attendance']['Row'] & {
  first_name: string | null
  last_name: string | null
  full_name: string | null
  department_name: string | null
  site_name: string | null
}

export interface AttendanceStats {
  total_employees: number
  present: number
  absent: number
  leave: number
  sick_leave: number
  total_hours: number
  total_overtime: number
  total: number
}

export interface AttendanceReport {
  attendance: AttendanceRow[]
  stats: AttendanceStats
}

const EMPTY_ATTENDANCE_STATS: AttendanceStats = {
  total_employees: 0,
  present: 0,
  absent: 0,
  leave: 0,
  sick_leave: 0,
  total_hours: 0,
  total_overtime: 0,
  total: 0,
}

export const attendanceKeys = {
  all: ['attendance'] as const,
  lists: (dateFrom?: string, dateTo?: string) =>
    [...attendanceKeys.all, 'list', dateFrom ?? 'today', dateTo ?? 'today'] as const,
  report: (dateFrom?: string, dateTo?: string) =>
    [...attendanceKeys.all, 'report', dateFrom ?? 'today', dateTo ?? 'today'] as const,
}

export const sitesKeys = {
  all: ['sites'] as const,
  lists: () => [...sitesKeys.all, 'list'] as const,
}

export const complianceKeys = {
  all: ['compliance'] as const,
  summary: () => [...complianceKeys.all, 'summary'] as const,
}

export interface ComplianceViolation {
  employee_id: string
  week_start: string
  ordinary_hours: number
  overtime_hours: number
  reasons: string[]
}

export interface ComplianceSummary {
  compliance_score: number
  pass_count: number
  total_checks: number
  violations: ComplianceViolation[]
}

export function useSites() {
  const { apiFetch } = useOrgApi()
  const { user } = useAuth()

  return useQuery({
    queryKey: sitesKeys.lists(),
    queryFn: async () => {
      const sites = await apiFetch<SiteRow[]>('org-sites')
      return sites ?? []
    },
    enabled: Boolean(user?.auth0_user_id),
    staleTime: 1000 * 60 * 10,
  })
}

function attendanceQueryString(dateFrom?: string, dateTo?: string) {
  const today = new Date().toISOString().slice(0, 10)
  return new URLSearchParams({
    date_from: dateFrom ?? today,
    date_to: dateTo ?? today,
  }).toString()
}

export function useAttendanceRecords(dateFrom?: string, dateTo?: string) {
  const { apiFetch } = useOrgApi()
  const { user } = useAuth()

  return useQuery<AttendanceRow[]>({
    queryKey: attendanceKeys.lists(dateFrom, dateTo),
    queryFn: async () => {
      const res = await apiFetch<AttendanceReport>(
        `org-attendance?${attendanceQueryString(dateFrom, dateTo)}`
      )
      return res?.attendance ?? []
    },
    enabled: Boolean(user?.auth0_user_id),
  })
}

export function useAttendanceReport(dateFrom?: string, dateTo?: string) {
  const { apiFetch } = useOrgApi()
  const { user } = useAuth()

  return useQuery<AttendanceReport>({
    queryKey: attendanceKeys.report(dateFrom, dateTo),
    queryFn: async () => {
      const res = await apiFetch<AttendanceReport>(
        `org-attendance?${attendanceQueryString(dateFrom, dateTo)}`
      )
      return (
        res ?? {
          attendance: [],
          stats: EMPTY_ATTENDANCE_STATS,
        }
      )
    },
    enabled: Boolean(user?.auth0_user_id),
  })
}

export function useComplianceCheck() {
  const { apiFetch } = useOrgApi()
  const { user } = useAuth()

  return useQuery({
    queryKey: complianceKeys.summary(),
    queryFn: () => apiFetch<ComplianceSummary>('compliance'),
    enabled: Boolean(user?.auth0_user_id),
    staleTime: 1000 * 60 * 5,
  })
}

export interface SiteRow {
  id: string
  auth0_org_id: string
  department_id: string
  name: string
  site_name: string
  address: string
  latitude: number
  longitude: number
  geo_radius_m: number
}

export interface DepartmentRow {
  id: string
  auth0_org_id: string
  department_name: string
}

export interface JobRoleRow {
  id: string
  auth0_org_id: string
  name: string
  base_role: string
}

export const departmentsKeys = {
  all: ['org_departments'] as const,
}

export const rolesKeys = {
  all: ['org_roles'] as const,
}

export function useDepartments() {
  const { apiFetch } = useOrgApi()
  const { user } = useAuth()

  return useQuery<DepartmentRow[]>({
    queryKey: departmentsKeys.all,
    queryFn: async () => {
      const rows = await apiFetch<DepartmentRow[]>('org-departments')
      return rows ?? []
    },
    enabled: Boolean(user?.auth0_user_id),
    staleTime: 1000 * 60 * 10,
  })
}

export function useRoles() {
  const { apiFetch } = useOrgApi()
  const { user } = useAuth()

  return useQuery<JobRoleRow[]>({
    queryKey: rolesKeys.all,
    queryFn: async () => {
      const res = await apiFetch<{ roles: JobRoleRow[] }>('org-roles')
      return res?.roles ?? []
    },
    enabled: Boolean(user?.auth0_user_id),
    staleTime: 1000 * 60 * 10,
  })
}

export interface ShiftRow {
  id: string
  auth0_org_id: string
  shift_name: string
  start_time: string
  end_time: string
  grace_period_minutes: number
  weekly_hours: number
}

export const shiftsKeys = {
  all: ['org_shifts'] as const,
}

export function useShifts() {
  const { apiFetch } = useOrgApi()
  const { user } = useAuth()

  return useQuery<ShiftRow[]>({
    queryKey: shiftsKeys.all,
    queryFn: async () => {
      const res = await apiFetch<{ shifts: ShiftRow[] }>('org-shifts')
      return res?.shifts ?? []
    },
    enabled: Boolean(user?.auth0_user_id),
    staleTime: 1000 * 60 * 10,
  })
}

export interface LeaveBalanceRow {
  leave_type: string
  balance_days: number
  updated_at: string | null
}

export const leaveKeys = {
  all: ['org_leave_balance'] as const,
  member: (auth0_user_id: string) => ['org_leave_balance', auth0_user_id] as const,
}

export function useLeaveBalances(auth0_user_id: string | null | undefined) {
  const { apiFetch } = useOrgApi()

  return useQuery<LeaveBalanceRow[]>({
    queryKey: leaveKeys.member(auth0_user_id ?? ''),
    queryFn: async () => {
      const res = await apiFetch<{ balances: LeaveBalanceRow[] }>(
        `org-leave?user_id=${encodeURIComponent(auth0_user_id!)}`
      )
      return res?.balances ?? []
    },
    enabled: Boolean(auth0_user_id),
    staleTime: 1000 * 60 * 5,
  })
}
