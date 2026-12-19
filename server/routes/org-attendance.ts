import { Router, Request, Response } from 'express'
import { query } from '../lib/database.js'
import { requirePermission } from '../lib/auth-middleware.js'

const router = Router()

const BCEA_STANDARD_SHIFT_HOURS = 9

interface AttendanceRow {
  id: string
  org_id: string
  user_id: string
  user_name: string
  site_id: string
  site_name: string | null
  clock_in: string
  clock_out: string | null
  status: 'on_site' | 'completed'
  bcea_overtime_flag: boolean
}

function readTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

// List Attendance Records (scoped to active org; managers/admins see org, members see own)
router.get('/', requirePermission('read:attendance'), async (req: Request, res: Response) => {
  const user = req.user
  const orgId = req.orgId
  if (!user || !orgId) {
    return res.status(401).json({ error: 'Unauthorized.' })
  }

  const isPrivileged = user.role === 'owner' || user.role === 'admin' || user.role === 'manager'

  try {
    const result = isPrivileged
      ? await query<AttendanceRow>(
          `SELECT a.id, a.org_id, a.user_id, a.user_name, a.site_id, s.name AS site_name,
                  a.clock_in, a.clock_out, a.status, a.bcea_overtime_flag
           FROM attendance_records a
           LEFT JOIN org_sites s ON s.id = a.site_id AND s.org_id = a.org_id
           WHERE a.org_id = $1
           ORDER BY a.clock_in DESC
           LIMIT 100`,
          [orgId]
        )
      : await query<AttendanceRow>(
          `SELECT a.id, a.org_id, a.user_id, a.user_name, a.site_id, s.name AS site_name,
                  a.clock_in, a.clock_out, a.status, a.bcea_overtime_flag
           FROM attendance_records a
           LEFT JOIN org_sites s ON s.id = a.site_id AND s.org_id = a.org_id
           WHERE a.org_id = $1 AND a.user_id = $2
           ORDER BY a.clock_in DESC
           LIMIT 100`,
          [orgId, user.auth0_user_id]
        )

    return res.status(200).json(result.rows)
  } catch (err: unknown) {
    console.error('[Attendance List Error]:', err)
    return res.status(500).json({ error: 'Failed to load attendance records.' })
  }
})

// Clock-In Endpoint
router.post(
  '/clock-in',
  requirePermission('write:attendance'),
  async (req: Request, res: Response) => {
    const user = req.user
    const orgId = req.orgId
    if (!user || !orgId) {
      return res.status(401).json({ error: 'Unauthorized.' })
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const siteId = readTrimmedString(body.site_id)
    if (!siteId) {
      return res.status(400).json({ error: 'site_id is required.' })
    }

    try {
      // Verify site belongs to the caller's organization
      const siteCheck = await query<{ id: string; name: string }>(
        `SELECT id, name FROM org_sites WHERE id = $1 AND org_id = $2 LIMIT 1`,
        [siteId, orgId]
      )
      if (siteCheck.rows.length === 0) {
        return res.status(404).json({ error: 'Site not found in active organization.' })
      }

      // Prevent duplicate open clock-in for the same user in this org
      const openCheck = await query<{ id: string }>(
        `SELECT id FROM attendance_records
       WHERE org_id = $1 AND user_id = $2 AND clock_out IS NULL
       LIMIT 1`,
        [orgId, user.auth0_user_id]
      )
      if (openCheck.rows.length > 0) {
        return res.status(409).json({
          error: 'An active shift is already open. Clock out before clocking in again.',
          record_id: openCheck.rows[0]?.id,
        })
      }

      const clockInIso = new Date().toISOString()
      const inserted = await query<{ id: string; clock_in: string }>(
        `INSERT INTO attendance_records (
         org_id, user_id, user_name, site_id, clock_in, status, bcea_overtime_flag
       )
       VALUES ($1, $2, $3, $4, $5, 'on_site', false)
       RETURNING id, clock_in`,
        [orgId, user.auth0_user_id, user.name, siteId, clockInIso]
      )

      const record = inserted.rows[0]!
      return res.status(201).json({
        status: 'success',
        record_id: record.id,
        site_id: siteId,
        site_name: siteCheck.rows[0]!.name,
        clock_in: record.clock_in,
      })
    } catch (err: unknown) {
      console.error('[Attendance Clock-In Error]:', err)
      return res.status(500).json({ error: 'Failed to clock in.' })
    }
  }
)

// Clock-Out Endpoint
router.post(
  '/clock-out',
  requirePermission('write:attendance'),
  async (req: Request, res: Response) => {
    const user = req.user
    const orgId = req.orgId
    if (!user || !orgId) {
      return res.status(401).json({ error: 'Unauthorized.' })
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const recordId = readTrimmedString(body.record_id)
    if (!recordId) {
      return res.status(400).json({ error: 'record_id is required.' })
    }

    try {
      const existing = await query<{ id: string; clock_in: string; clock_out: string | null }>(
        `SELECT id, clock_in, clock_out
       FROM attendance_records
       WHERE id = $1 AND org_id = $2 AND user_id = $3
       LIMIT 1`,
        [recordId, orgId, user.auth0_user_id]
      )

      const current = existing.rows[0]
      if (!current) {
        return res.status(404).json({ error: 'Attendance record not found.' })
      }
      if (current.clock_out) {
        return res.status(409).json({ error: 'Attendance record is already clocked out.' })
      }

      const clockOutDate = new Date()
      const clockInMs = new Date(current.clock_in).getTime()
      const elapsedHours = Math.max(0, (clockOutDate.getTime() - clockInMs) / 3_600_000)
      const totalHours = Math.round(elapsedHours * 100) / 100
      const overtimeFlag = totalHours > BCEA_STANDARD_SHIFT_HOURS
      const clockOutIso = clockOutDate.toISOString()

      await query(
        `UPDATE attendance_records
       SET clock_out = $1, total_hours = $2, status = 'completed', bcea_overtime_flag = $3
       WHERE id = $4 AND org_id = $5`,
        [clockOutIso, totalHours, overtimeFlag, recordId, orgId]
      )

      return res.status(200).json({
        status: 'success',
        record_id: recordId,
        clock_out: clockOutIso,
        total_hours: totalHours,
        bcea_overtime_flag: overtimeFlag,
      })
    } catch (err: unknown) {
      console.error('[Attendance Clock-Out Error]:', err)
      return res.status(500).json({ error: 'Failed to clock out.' })
    }
  }
)

export default router
