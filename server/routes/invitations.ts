import crypto from 'crypto'
import { Router, Request, Response } from 'express'
import { query } from '../lib/database.js'
import { requireAuth, requireOrg, requirePermission } from '../lib/auth-middleware.js'
import type { OrgRole } from '../lib/permissions.js'

const router = Router()

const INVITABLE_ROLES: readonly OrgRole[] = ['admin', 'manager', 'member']
const INVITE_TTL_DAYS = 7

const APP_BASE_URL = (
  process.env.APP_BASE_URL ||
  process.env.BASE_URL ||
  'https://app.easyops.co.za'
)
  .trim()
  .replace(/\/+$/, '')

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function normalizeInviteRole(rawRole: unknown): OrgRole {
  if (typeof rawRole === 'string') {
    const normalized = rawRole.trim().toLowerCase()
    if ((INVITABLE_ROLES as readonly string[]).includes(normalized)) {
      return normalized as OrgRole
    }
  }
  return 'member'
}

// Create Invitation (Requires write:invitations permission)
router.post(
  '/',
  requireAuth,
  requireOrg,
  requirePermission('write:invitations'),
  async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const role = normalizeInviteRole(body.role)

    if (!email || !isValidEmail(email)) {
      return res.status(400).json({ error: 'Valid recipient email is required.' })
    }

    const orgId = req.orgId!
    const invitedBy = req.user!.auth0_user_id
    const token = crypto.randomBytes(24).toString('hex')
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex')
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000)

    try {
      await query(
        `INSERT INTO org_invitations (
           org_id, email, role, token_hash, invited_by, status, expires_at, created_at
         )
         VALUES ($1, $2, $3, $4, $5, 'pending', $6, NOW())`,
        [orgId, email, role, tokenHash, invitedBy, expiresAt.toISOString()]
      )

      const inviteUrl = `${APP_BASE_URL}/accept-invite?token=${encodeURIComponent(token)}`

      return res.status(201).json({
        status: 'created',
        invitation: {
          email,
          role,
          org_id: orgId,
          expires_at: expiresAt.toISOString(),
          invite_url: inviteUrl,
        },
      })
    } catch (err: unknown) {
      console.error('[Invitations Create Error]:', err)
      return res.status(500).json({ error: 'Failed to create invitation.' })
    }
  }
)

// Validate Invitation Token (Authenticated/Org-scoped lookup; expose public accept via dedicated router)
router.get('/validate/:token', async (req: Request, res: Response) => {
  const rawToken = typeof req.params.token === 'string' ? req.params.token.trim() : ''
  if (!/^[a-f0-9]{32,128}$/i.test(rawToken)) {
    return res.status(404).json({ error: 'Invalid invitation token.' })
  }

  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex')

  try {
    const result = await query<{
      email: string
      role: OrgRole
      org_id: string
      status: string
      expires_at: string
    }>(
      `SELECT email, role, org_id, status, expires_at
       FROM org_invitations
       WHERE token_hash = $1
       LIMIT 1`,
      [tokenHash]
    )

    const invite = result.rows[0]
    if (!invite || invite.status !== 'pending') {
      return res.status(404).json({ error: 'Invitation not found or already used.' })
    }

    if (new Date(invite.expires_at).getTime() <= Date.now()) {
      return res.status(410).json({ error: 'Invitation has expired.' })
    }

    return res.status(200).json({
      status: 'valid',
      invitation: {
        email: invite.email,
        role: invite.role,
        org_id: invite.org_id,
        expires_at: invite.expires_at,
      },
    })
  } catch (err: unknown) {
    console.error('[Invitations Validate Error]:', err)
    return res.status(500).json({ error: 'Failed to validate invitation.' })
  }
})

export default router
