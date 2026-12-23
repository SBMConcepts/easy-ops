import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useOrgApi } from './useOrgApi'
import { useAuth } from '../contexts/AuthContext'

export interface AttendanceRecord {
  id: string
  user_id: string
  user_name: string
  site_id: string
  site_name: string
  clock_in: string
  clock_out?: string
  total_hours?: number
  status: 'on_site' | 'completed' | 'flagged'
  bcea_overtime_flag: boolean
}

export interface Site {
  id: string
  name: string
  location: string
  active_workers_count: number
}

export interface OrgMember {
  id: string
  name: string
  email: string
  role: 'owner' | 'admin' | 'manager' | 'member'
  site_name?: string
}

export interface ClockInInput {
  siteId: string
  notes?: string
}

export interface ClockOutInput {
  recordId: string
  notes?: string
}

export const orgQueryKeys = {
  all: (orgId: string | null) => ['org', orgId] as const,
  attendance: (orgId: string | null, siteIdFilter?: string) =>
    ['org', orgId, 'attendance', siteIdFilter ?? 'all'] as const,
  sites: (orgId: string | null) => ['org', orgId, 'sites'] as const,
  members: (orgId: string | null) => ['org', orgId, 'members'] as const,
}

export function useOrgData(siteIdFilter?: string) {
  const { user, organization, isAuthenticated, isLoading: isAuthLoading } = useAuth()
  const activeOrgId = user?.auth0_org_id ?? organization?.auth0_org_id ?? null
  const { fetchJson } = useOrgApi({ orgId: activeOrgId })
  const queryClient = useQueryClient()

  const canFetch = isAuthenticated && !isAuthLoading && Boolean(activeOrgId)

  // 1. Fetch Attendance Records
  const attendanceQuery = useQuery<AttendanceRecord[]>({
    queryKey: orgQueryKeys.attendance(activeOrgId, siteIdFilter),
    enabled: canFetch,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams()
      if (activeOrgId) params.set('orgId', activeOrgId)
      if (siteIdFilter) params.set('siteId', siteIdFilter)
      const query = params.toString() ? `?${params.toString()}` : ''

      const data = await fetchJson<AttendanceRecord[]>(`/api/attendance${query}`, {
        method: 'GET',
        signal,
      })
      return data ?? []
    },
    staleTime: 30_000,
  })

  // 2. Fetch Sites
  const sitesQuery = useQuery<Site[]>({
    queryKey: orgQueryKeys.sites(activeOrgId),
    enabled: canFetch,
    queryFn: async ({ signal }) => {
      const query = activeOrgId ? `?orgId=${encodeURIComponent(activeOrgId)}` : ''
      const data = await fetchJson<Site[]>(`/api/sites${query}`, {
        method: 'GET',
        signal,
      })
      return data ?? []
    },
    staleTime: 60_000,
  })

  // 3. Fetch Organization Members
  const membersQuery = useQuery<OrgMember[]>({
    queryKey: orgQueryKeys.members(activeOrgId),
    enabled: canFetch,
    queryFn: async ({ signal }) => {
      const query = activeOrgId ? `?orgId=${encodeURIComponent(activeOrgId)}` : ''
      const data = await fetchJson<OrgMember[]>(`/api/org-members${query}`, {
        method: 'GET',
        signal,
      })
      return data ?? []
    },
    staleTime: 60_000,
  })

  // Mutations with tenant-scoped invalidation
  const clockInMutation = useMutation({
    mutationFn: async (input: ClockInInput) =>
      fetchJson<AttendanceRecord>('/api/attendance/clock-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orgId: activeOrgId,
          siteId: input.siteId,
          notes: input.notes,
        }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orgQueryKeys.all(activeOrgId) })
    },
  })

  const clockOutMutation = useMutation({
    mutationFn: async (input: ClockOutInput) =>
      fetchJson<AttendanceRecord>(
        `/api/attendance/${encodeURIComponent(input.recordId)}/clock-out`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orgId: activeOrgId,
            notes: input.notes,
          }),
        }
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orgQueryKeys.all(activeOrgId) })
    },
  })

  return {
    activeOrgId,
    attendanceQuery,
    sitesQuery,
    membersQuery,
    attendance: attendanceQuery.data ?? [],
    sites: sitesQuery.data ?? [],
    members: membersQuery.data ?? [],
    isLoading:
      isAuthLoading || attendanceQuery.isLoading || sitesQuery.isLoading || membersQuery.isLoading,
    clockInMutation,
    clockOutMutation,
    refetchAll: async () => {
      await queryClient.invalidateQueries({ queryKey: orgQueryKeys.all(activeOrgId) })
    },
  }
}

export function useAttendanceRecords(siteIdFilter?: string) {
  return useOrgData(siteIdFilter).attendanceQuery
}

export default useOrgData
