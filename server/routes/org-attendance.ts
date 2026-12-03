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
  return parsed.toISOString().slice(0, 10) === value ? value : null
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
        'id, auth0_org_id, auth0_user_id, date, method, status, hours_worked, overtime, created_at, department_id, site_id'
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
      res.status(500).json({ error: error.message })
      return
    }
    if (membersError) {
      res.status(500).json({ error: membersError.message })
      return
    }

    const rows = data ?? []

    // org_attendance stores only raw references (auth0_user_id, department_id,
    // site_id). Resolve those to human-readable identities so the client never
    // has to display an Auth0 sub or a UUID. The attendance user is the same
    // auth0_user_id that keys org_members / user_credentials; the person's
    // first/last name lives on the users row for that sub.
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
        res.status(500).json({ error: usersErr.message })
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
      res.status(500).json({ error: lookupErr.message })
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
      auth0_org_id?: string
      auth0_user_id?: string
      date?: string
      method?: string
      hours_worked?: number
      overtime?: number
      status?: string
    }
    const status = body.status ?? 'present'
    if (!body.date || !isCheckInMethod(body.method) || !isAttendanceStatus(status)) {
      res.status(400).json({ error: 'date and a valid check-in method are required.' })
      return
    }

    // Inherit the member's assigned department & site so the attendance record
    // captures where they checked in. Resolved server-side from the membership,
    // never trusted from the request body. department_id is NOT NULL on
    // org_attendance, so a member with no department assigned cannot check in.
    const { data: membership } = await supabase
      .from('org_members')
      .select('department_id, site_id')
      .eq('auth0_org_id', req.orgId!)
      .eq('auth0_user_id', req.auth?.sub ?? '')
      .maybeSingle()

    if (!membership?.department_id) {
      res.status(400).json({
        error: 'You must have an assigned department before you can check in. Contact an admin.',
      })
      return
    }

    const { data, error } = await supabase
      .from('org_attendance')
      .upsert(
        {
          auth0_org_id: req.orgId!,
          auth0_user_id: req.auth?.sub ?? '',
          date: body.date,
          method: body.method,
          status,
          hours_worked: Number(body.hours_worked ?? 0),
          overtime: Number(body.overtime ?? 0),
          department_id: membership.department_id,
          site_id: membership.site_id ?? null,
        },
        { onConflict: 'auth0_user_id,auth0_org_id,date' }
      )
      .select(
        'id, auth0_org_id, auth0_user_id, date, method, status, hours_worked, overtime, created_at, department_id, site_id'
      )
      .single()
    if (error) {
      res.status(500).json({ error: error.message })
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
