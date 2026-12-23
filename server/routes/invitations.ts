import crypto from 'crypto'
import { Router, Request, Response } from 'express'
import { Pool } from 'pg'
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

let pool: Pool | null = null

function getPgPool(): Pool {
  const connectionString = (
    process.env.SUPABASE_DATABASE_URL ||
    process.env.VITE_SUPABASE_DATABASE_URL ||
    process.env.DATABASE_URL ||
    ''
  ).trim()

  if (!connectionString) {
    throw new Error('Database connection string is not configured.')
  }

  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    })
  }
  return pool
}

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

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex')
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
    const rawToken = crypto.randomBytes(24).toString('hex')
    const tokenHash = hashToken(rawToken)
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000)

    try {
      await query(
        `INSERT INTO public.invitations (
           auth0_org_id, email, role, token, token_hash, invited_by, expires_at, created_at
         )
         VALUES ($1, $2, $3::public.org_role, $4, $5, $6, $7, NOW())`,
        [orgId, email, role, tokenHash, tokenHash, invitedBy, expiresAt.toISOString()]
      )

      const inviteUrl = `${APP_BASE_URL}/accept-invite?token=${encodeURIComponent(rawToken)}`

      return res.status(201).json({
        status: 'created',
        invitation: {
          email,
          role,
          auth0_org_id: orgId,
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

// Validate Invitation Token
router.get('/validate/:token', async (req: Request, res: Response) => {
  const rawToken = typeof req.params.token === 'string' ? req.params.token.trim() : ''
  if (!/^[a-f0-9]{32,128}$/i.test(rawToken)) {
    return res.status(404).json({ error: 'Invalid invitation token.' })
  }

  const tokenHash = hashToken(rawToken)

  try {
    const result = await query<{
      email: string | null
      role: OrgRole
      auth0_org_id: string
      expires_at: string
      accepted_at: string | null
      revoked_at: string | null
    }>(
      `SELECT email, role, auth0_org_id, expires_at, accepted_at, revoked_at
       FROM public.invitations
       WHERE token_hash = $1 OR token = $1
       LIMIT 1`,
      [tokenHash]
    )

    const invite = result.rows[0]
    if (!invite || invite.revoked_at || invite.accepted_at) {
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
        auth0_org_id: invite.auth0_org_id,
        expires_at: invite.expires_at,
      },
    })
  } catch (err: unknown) {
    console.error('[Invitations Validate Error]:', err)
    return res.status(500).json({ error: 'Failed to validate invitation.' })
  }
})

// Accept Invitation & Upsert org_members inside a Postgres Transaction
router.post('/accept', requireAuth, async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>
  const rawToken = typeof body.token === 'string' ? body.token.trim() : ''
  if (!/^[a-f0-9]{32,128}$/i.test(rawToken)) {
    return res.status(400).json({ error: 'Valid invitation token is required.' })
  }

  const tokenHash = hashToken(rawToken)
  const auth0UserId = req.user!.auth0_user_id
  const userEmail = (req.user!.email || '').trim().toLowerCase()
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : req.user!.name || ''
  const firstName = typeof body.first_name === 'string' ? body.first_name.trim() : ''
  const lastName = typeof body.last_name === 'string' ? body.last_name.trim() : ''

  const client = await getPgPool().connect()

  try {
    await client.query('BEGIN')

    const inviteRes = await client.query<{
      id: string
      auth0_org_id: string
      email: string | null
      role: OrgRole
      expires_at: string
      accepted_at: string | null
      accepted_member_id: string | null
      revoked_at: string | null
    }>(
      `SELECT id, auth0_org_id, email, role, expires_at, accepted_at, accepted_member_id, revoked_at
       FROM public.invitations
       WHERE token_hash = $1 OR token = $1
       FOR UPDATE`,
      [tokenHash]
    )

    const invite = inviteRes.rows[0]
    if (!invite) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'Invitation not found.' })
    }

    if (invite.revoked_at) {
      await client.query('ROLLBACK')
      return res.status(409).json({ error: 'Invitation has been revoked.' })
    }

    if (new Date(invite.expires_at).getTime() <= Date.now()) {
      await client.query('ROLLBACK')
      return res.status(410).json({ error: 'Invitation has expired.' })
    }

    if (invite.email && userEmail && invite.email.toLowerCase() !== userEmail) {
      await client.query('ROLLBACK')
      return res.status(403).json({ error: 'Invitation email does not match authenticated user.' })
    }

    if (invite.accepted_at && invite.accepted_member_id) {
      await client.query('COMMIT')
      return res.status(200).json({
        status: 'already_accepted',
        auth0_org_id: invite.auth0_org_id,
        member_id: invite.accepted_member_id,
        role: invite.role,
      })
    }

    // Satisfy org_members FK constraints in order: users -> user_credentials -> org_members
    await client.query(
      `INSERT INTO public.users (auth0_user_id, email)
       VALUES ($1, $2)
       ON CONFLICT (auth0_user_id) DO UPDATE
         SET email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE public.users.email END`,
      [auth0UserId, userEmail || invite.email || '']
    )

    await client.query(
      `INSERT INTO public.user_credentials (auth0_org_id, auth0_user_id)
       VALUES ($1, $2)
       ON CONFLICT (auth0_org_id, auth0_user_id) DO NOTHING`,
      [invite.auth0_org_id, auth0UserId]
    )

    const memberRes = await client.query<{ id: string }>(
      `INSERT INTO public.org_members (
         auth0_org_id, auth0_user_id, role, status, full_name, first_name, last_name, manager_id
       )
       VALUES ($1, $2, $3::public.org_role, 'active'::public.member_status, $4, $5, $6, NULL)
       ON CONFLICT (auth0_org_id, auth0_user_id) DO UPDATE
         SET role = GREATEST(public.org_members.role, EXCLUDED.role),
             status = 'active'::public.member_status,
             full_name = CASE WHEN EXCLUDED.full_name <> '' THEN EXCLUDED.full_name ELSE public.org_members.full_name END,
             first_name = CASE WHEN EXCLUDED.first_name <> '' THEN EXCLUDED.first_name ELSE public.org_members.first_name END,
             last_name = CASE WHEN EXCLUDED.last_name <> '' THEN EXCLUDED.last_name ELSE public.org_members.last_name END,
             updated_at = NOW()
       RETURNING id`,
      [invite.auth0_org_id, auth0UserId, invite.role, fullName, firstName, lastName]
    )

    const memberId = memberRes.rows[0]?.id

    await client.query(
      `UPDATE public.invitations
          SET accepted_at = NOW(),
              accepted_member_id = $2
        WHERE id = $1`,
      [invite.id, memberId]
    )

    await client.query('COMMIT')

    return res.status(200).json({
      status: 'accepted',
      auth0_org_id: invite.auth0_org_id,
      member_id: memberId,
      role: invite.role,
    })
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('[Invitations Accept Error]:', err)
    return res.status(500).json({ error: 'Failed to accept invitation.' })
  } finally {
    client.release()
  }
})

export default router
