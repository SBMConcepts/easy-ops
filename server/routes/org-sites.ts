import { Router, Request, Response } from 'express'
import { query } from '../lib/database.js'
import { requirePermission } from '../lib/auth-middleware.js'

const router = Router()

interface SiteRow {
  id: string
  org_id: string
  name: string
  location: string
  active_workers_count: number
}

function readTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

// List Sites (scoped to active tenant with live open-shift worker counts)
router.get('/', requirePermission('read:attendance'), async (req: Request, res: Response) => {
  const orgId = req.orgId
  if (!orgId) {
    return res.status(400).json({ error: 'Missing organization context.' })
  }

  try {
    const result = await query<SiteRow>(
      `SELECT
         s.id,
         s.org_id,
         s.name,
         s.location,
         COUNT(a.id) FILTER (WHERE a.clock_out IS NULL)::int AS active_workers_count
       FROM org_sites s
       LEFT JOIN attendance_records a
         ON a.site_id = s.id AND a.org_id = s.org_id
       WHERE s.org_id = $1
       GROUP BY s.id, s.org_id, s.name, s.location
       ORDER BY s.name ASC`,
      [orgId]
    )

    return res.status(200).json(result.rows)
  } catch (err: unknown) {
    console.error('[Sites List Error]:', err)
    return res.status(500).json({ error: 'Failed to load organization sites.' })
  }
})

// Create Site (owners and admins only)
router.post('/', requirePermission('manage:sites'), async (req: Request, res: Response) => {
  const orgId = req.orgId
  if (!orgId) {
    return res.status(400).json({ error: 'Missing organization context.' })
  }

  const body = (req.body ?? {}) as Record<string, unknown>
  const name = readTrimmedString(body.name)
  const location = readTrimmedString(body.location)

  if (!name || !location) {
    return res.status(400).json({ error: 'name and location are required.' })
  }

  try {
    const inserted = await query<SiteRow>(
      `INSERT INTO org_sites (org_id, name, location)
       VALUES ($1, $2, $3)
       RETURNING id, org_id, name, location, 0::int AS active_workers_count`,
      [orgId, name, location]
    )

    return res.status(201).json(inserted.rows[0])
  } catch (err: unknown) {
    console.error('[Sites Create Error]:', err)
    return res.status(500).json({ error: 'Failed to create organization site.' })
  }
})

// Update Site Details
router.patch('/:id', requirePermission('manage:sites'), async (req: Request, res: Response) => {
  const orgId = req.orgId
  const siteId = readTrimmedString(req.params.id)
  if (!orgId || !siteId) {
    return res.status(400).json({ error: 'Invalid site or organization context.' })
  }

  const body = (req.body ?? {}) as Record<string, unknown>
  const name = body.name !== undefined ? readTrimmedString(body.name) : undefined
  const location = body.location !== undefined ? readTrimmedString(body.location) : undefined

  if (name === '' || location === '' || (name === undefined && location === undefined)) {
    return res.status(400).json({ error: 'Provide a non-empty name or location to update.' })
  }

  try {
    const updated = await query<SiteRow>(
      `UPDATE org_sites
       SET name = COALESCE($1, name),
           location = COALESCE($2, location),
           updated_at = NOW()
       WHERE id = $3 AND org_id = $4
       RETURNING id, org_id, name, location`,
      [name ?? null, location ?? null, siteId, orgId]
    )

    if (updated.rows.length === 0) {
      return res.status(404).json({ error: 'Site not found in active organization.' })
    }

    return res.status(200).json(updated.rows[0])
  } catch (err: unknown) {
    console.error('[Sites Update Error]:', err)
    return res.status(500).json({ error: 'Failed to update organization site.' })
  }
})

export default router
