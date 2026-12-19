import crypto from 'crypto'
import { Router, Request, Response } from 'express'
import { pool, query } from '../lib/database.js'
import type { OrgRole } from '../lib/permissions.js'

const router = Router()

const VALID_ROLES: readonly OrgRole[] = ['owner', 'admin', 'manager', 'member']

function isValidApiKey(
  provided: string | string[] | undefined,
  expected: string | undefined
): boolean {
  if (typeof provided !== 'string' || !expected) {
    return false
  }
  const a = Buffer.from(provided, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) {
    return false
  }
  return crypto.timingSafeEqual(a, b)
}

function normalizeRole(rawRole: unknown): OrgRole {
  if (typeof rawRole === 'string') {
    const normalized = rawRole.trim().toLowerCase()
    if ((VALID_ROLES as readonly string[]).includes(normalized)) {
      return normalized as OrgRole
    }
  }
  return 'member'
}

router.post('/', async (req: Request, res: Response) => {
  const expectedSecret = process.env.AUTH0_SYNC_SECRET?.trim()
  if (!expectedSecret) {
    return res.status(500).json({ error: 'Server misconfiguration: Missing AUTH0_SYNC_SECRET.' })
  }

  const providedKey = req.headers['x-api-key']
  if (!isValidApiKey(providedKey, expectedSecret)) {
    return res.status(401).json({ error: 'Unauthorized: Invalid sync secret.' })
  }

  const body = (req.body ?? {}) as Record<string, unknown>
  const userId = typeof body.user_id === 'string' ? body.user_id.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : email
  const orgId = typeof body.org_id === 'string' ? body.org_id.trim() : ''
  const role = normalizeRole(body.role)

  if (!userId || !email) {
    return res.status(400).json({ error: 'user_id and email are required.' })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    await client.query(
      `INSERT INTO user_credentials (id, email, name, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (id) DO UPDATE
       SET email = EXCLUDED.email,
           name = EXCLUDED.name,
           updated_at = NOW();`,
      [userId, email, name]
    )

    if (orgId) {
      await client.query(
        `INSERT INTO org_members (org_id, user_id, role, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (org_id, user_id) DO UPDATE
         SET role = EXCLUDED.role,
             updated_at = NOW();`,
        [orgId, userId, role]
      )
    }

    await client.query('COMMIT')

    return res.status(200).json({
      status: 'synced',
      user_id: userId,
      tenant_id: orgId || null,
    })
  } catch (err: unknown) {
    try {
      await client.query('ROLLBACK')
    } catch {
      // Ignore rollback failure after primary error
    }
    console.error('[Auth Sync DB Error]:', err)
    return res.status(500).json({ error: 'Failed to synchronize user identity.' })
  } finally {
    client.release()
  }
})

export default router
