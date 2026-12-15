import { Router, type Response } from 'express'

import {
  requireAuth,
  requireOrg,
  requirePermission,
  type AuthedRequest,
} from '../lib/auth-middleware.js'
import { supabaseAdmin } from '../lib/supabase-admin.js'
import type { Database } from '../types/supabase.js'

type CheckInMethod = Database['public']['Enums']['attendance_method']
type AttendanceStatus = Database['public']['Enums']['attendance_status']

interface CampusZone {
  id: string
  site_id: string | null
  center_lat: number
  center_lng: number
  radius_meters: number
  polygon_coordinates: Database['public']['Tables']['school_campus_zones']['Row']['polygon_coordinates']
}

const CHECK_IN_METHODS = new Set<CheckInMethod>(['whatsapp', 'biometric', 'ussd', 'qr'])
const ATTENDANCE_STATUSES = new Set<AttendanceStatus>(['present', 'absent', 'leave', 'sick_leave'])
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function isCheckInMethod(value: unknown): value is CheckInMethod {
  return typeof value === 'string' && CHECK_IN_METHODS.has(value as CheckInMethod)
}

function isAttendanceStatus(value: unknown): value is AttendanceStatus {
  return typeof value === 'string' && ATTENDANCE_STATUSES.has(value as AttendanceStatus)
}

function readDateParam(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null

  const parsed = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString().slice(0, 10) === value ? value : null
}

function isCoordinatePair(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    value[0] >= -90 &&
    value[0] <= 90 &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[1]) &&
    value[1] >= -180 &&
    value[1] <= 180
  )
}

function isWithinPolygon(latitude: number, longitude: number, polygon: unknown): boolean {
  if (!Array.isArray(polygon) || polygon.length < 4 || !polygon.every(isCoordinatePair)) {
    return false
  }
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [latI, lngI] = polygon[i]
    const [latJ, lngJ] = polygon[j]
    const intersects =
      lngI > longitude !== lngJ > longitude &&
      latitude < ((latJ - latI) * (longitude - lngI)) / (lngJ - lngI) + latI
    if (intersects) inside = !inside
  }
  return inside
}

function isInsideCampusZone(latitude: number, longitude: number, zone: CampusZone): boolean {
  if (zone.polygon_coordinates !== null) {
    return isWithinPolygon(latitude, longitude, zone.polygon_coordinates)
  }
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const lat1 = radians(latitude)
  const lat2 = radians(zone.center_lat)
  const deltaLat = lat2 - lat1
  const deltaLng = radians(zone.center_lng - longitude)
  const a =
    Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2
  const distanceMeters = 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return distanceMeters <= zone.radius_meters
}

const router = Router()

export function createGetOrgAttendanceHandler(supabase: typeof supabaseAdmin = supabaseAdmin) {
  return async (req: AuthedRequest, res: Response): Promise<void> => {
    const dateFrom = readDateParam(req.query.date_from)
    const dateTo = readDateParam(req.query.date_to)
    if (dateFrom === null || dateTo === null || (dateFrom && dateTo && dateFrom > dateTo)) {
      res.status(400).json({ error: 'date_from and date_to must be valid ISO dates.' })
      return
    }

    let attendanceQuery = supabase
      .from('org_attendance')
      .select(
        'id, auth0_org_id, auth0_user_id, date, method, status, hours_worked, overtime, created_at, department_id, site_id, school_campus_zone_id'
      )
      .eq('auth0_org_id', req.orgId!)
    if (dateFrom) attendanceQuery = attendanceQuery.gte('date', dateFrom)
    if (dateTo) attendanceQuery = attendanceQuery.lte('date', dateTo)

    const [{ data, error }, { count: totalEmployees, error: membersError }] = await Promise.all([
      attendanceQuery.order('date', { ascending: false }),
      supabase
        .from('org_members')
        .select('id', { count: 'exact', head: true })
        .eq('auth0_org_id', req.orgId!)
        .eq('status', 'active'),
    ])
    if (error) {
      console.error('GET /api/org-attendance query failed:', error)
      res.status(500).json({ error: 'Failed to load attendance records.' })
      return
    }
    if (membersError) {
      console.error('GET /api/org-attendance member count failed:', membersError)
      res.status(500).json({ error: 'Failed to load organization member count.' })
      return
    }

    const rows = data ?? []
    const authUserIds = [
      ...new Set(
        rows
          .map((r) => r.auth0_user_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      ),
    ]

    const usersBySub = new Map<
      string,
      { first_name: string; last_name: string; full_name: string }
    >()
    if (authUserIds.length > 0) {
      const { data: users, error: usersErr } = await supabase
        .from('org_members')
        .select('auth0_user_id, first_name, last_name, full_name')
        .eq('auth0_org_id', req.orgId!)
        .in('auth0_user_id', authUserIds)
      if (usersErr) {
        console.error('GET /api/org-attendance members lookup failed:', usersErr)
        res.status(500).json({ error: 'Failed to load member details.' })
        return
      }
      for (const u of users ?? []) usersBySub.set(u.auth0_user_id, u)
    }

    const [deptsRes, sitesRes] = await Promise.all([
      supabase.from('org_departments').select('id, department_name').eq('auth0_org_id', req.orgId!),
      supabase.from('org_sites').select('id, site_name').eq('auth0_org_id', req.orgId!),
    ])
    const lookupErr = deptsRes.error ?? sitesRes.error
    if (lookupErr) {
      console.error('GET /api/org-attendance lookups failed:', lookupErr)
      res.status(500).json({ error: 'Failed to load department or site metadata.' })
      return
    }
    const deptById = new Map((deptsRes.data ?? []).map((d) => [d.id, d.department_name]))
    const siteById = new Map((sitesRes.data ?? []).map((s) => [s.id, s.site_name]))

    const attendance = rows.map((r) => {
      const u = r.auth0_user_id ? usersBySub.get(r.auth0_user_id) : undefined
      return {
        ...r,
        first_name: u?.first_name ?? null,
        last_name: u?.last_name ?? null,
        full_name: u?.full_name ?? null,
        department_name: r.department_id ? (deptById.get(r.department_id) ?? null) : null,
        site_name: r.site_id ? (siteById.get(r.site_id) ?? null) : null,
      }
    })

    const stats = {
      total_employees: totalEmployees ?? 0,
      present: 0,
      absent: 0,
      leave: 0,
      sick_leave: 0,
      total_hours: 0,
      total_overtime: 0,
      total: rows.length,
    }
    for (const row of rows) {
      stats[row.status] += 1
      stats.total_hours += Number(row.hours_worked ?? 0)
      stats.total_overtime += Number(row.overtime ?? 0)
    }

    res.json({ attendance, stats })
  }
}

router.get(
  '/api/org-attendance',
  requireAuth,
  requireOrg,
  requirePermission('read:org_attendance'),
  createGetOrgAttendanceHandler()
)

export function createPostOrgAttendanceHandler(supabase: typeof supabaseAdmin = supabaseAdmin) {
  return async (req: AuthedRequest, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as {
      date?: string
      latitude?: number
      longitude?: number
      method?: string
      hours_worked?: number
      overtime?: number
      status?: string
    }
    const status = body.status ?? 'present'
    const date = readDateParam(body.date)
    if (!date || !isCheckInMethod(body.method) || !isAttendanceStatus(status)) {
      res.status(400).json({ error: 'date and a valid check-in method are required.' })
      return
    }

    const { data: membership, error: membershipError } = await supabase
      .from('org_members')
      .select('department_id, site_id, job_role_id, status')
      .eq('auth0_org_id', req.orgId!)
      .eq('auth0_user_id', req.auth?.sub ?? '')
      .maybeSingle()

    if (membershipError) {
      console.error('POST /api/org-attendance membership lookup failed:', membershipError)
      res.status(500).json({ error: 'Failed to verify membership.' })
      return
    }
    if (!membership || membership.status !== 'active') {
      res.status(403).json({ error: 'Active organization membership is required to check in.' })
      return
    }
    if (!membership.department_id) {
      res.status(400).json({
        error: 'You must have an assigned department before you can check in. Contact an admin.',
      })
      return
    }

    const { data: zones, error: zonesError } = await supabase
      .from('school_campus_zones')
      .select('id, site_id, center_lat, center_lng, radius_meters, polygon_coordinates')
      .eq('auth0_org_id', req.orgId!)
      .eq('is_active', true)
      .order('zone_name')
    if (zonesError) {
      console.error('POST /api/org-attendance campus zones failed:', zonesError)
      res.status(500).json({ error: 'Campus zones could not be verified.' })
      return
    }

    const relevantZones = ((zones ?? []) as CampusZone[]).filter(
      (zone) => zone.site_id === null || zone.site_id === membership.site_id
    )
    let schoolCampusZoneId: string | null = null
    if (relevantZones.length > 0) {
      const { latitude, longitude } = body
      if (
        typeof latitude !== 'number' ||
        typeof longitude !== 'number' ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        res.status(400).json({ error: 'Enable device location to check in to this campus.' })
        return
      }

      const matchingZones = relevantZones.filter((zone) =>
        isInsideCampusZone(latitude, longitude, zone)
      )
      if (matchingZones.length === 0) {
        res.status(403).json({ error: 'Your location is outside the configured campus zones.' })
        return
      }

      const { data: roleAccess, error: roleAccessError } = await supabase
        .from('school_campus_zone_role_access')
        .select('zone_id, job_role_id')
        .eq('auth0_org_id', req.orgId!)
        .in(
          'zone_id',
          matchingZones.map((zone) => zone.id)
        )
      if (roleAccessError) {
        console.error('POST /api/org-attendance role access failed:', roleAccessError)
        res.status(500).json({ error: 'Campus zone role access could not be verified.' })
        return
      }

      const roleIdsByZone = new Map<string, string[]>()
      for (const assignment of roleAccess ?? []) {
        const roleIds = roleIdsByZone.get(assignment.zone_id) ?? []
        roleIds.push(assignment.job_role_id)
        roleIdsByZone.set(assignment.zone_id, roleIds)
      }
      const allowedZone = matchingZones.find((zone) => {
        const allowedRoles = roleIdsByZone.get(zone.id) ?? []
        return (
          allowedRoles.length === 0 ||
          (!!membership.job_role_id && allowedRoles.includes(membership.job_role_id))
        )
      })
      if (!allowedZone) {
        res
          .status(403)
          .json({ error: 'Your job role is not permitted to check in at this campus zone.' })
        return
      }
      schoolCampusZoneId = allowedZone.id
    }

    const { data, error } = await supabase
      .from('org_attendance')
      .upsert(
        {
          auth0_org_id: req.orgId!,
          auth0_user_id: req.auth?.sub ?? '',
          date,
          method: body.method,
          status,
          hours_worked: Number(body.hours_worked ?? 0),
          overtime: Number(body.overtime ?? 0),
          department_id: membership.department_id,
          site_id: membership.site_id ?? null,
          school_campus_zone_id: schoolCampusZoneId,
        },
        { onConflict: 'auth0_user_id,auth0_org_id,date' }
      )
      .select(
        'id, auth0_org_id, auth0_user_id, date, method, status, hours_worked, overtime, created_at, department_id, site_id, school_campus_zone_id'
      )
      .single()
    if (error) {
      console.error('POST /api/org-attendance upsert failed:', error)
      res.status(500).json({ error: 'Failed to save attendance record.' })
      return
    }
    res.status(201).json(data)
  }
}

router.post(
  '/api/org-attendance',
  requireAuth,
  requireOrg,
  requirePermission('write:org_attendance'),
  createPostOrgAttendanceHandler()
)

export default router
