import crypto from 'crypto'
import { Router, Request, Response } from 'express'
import { pool } from '../lib/database.js'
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

function splitName(fullName: string, givenName: string, familyName: string) {
  if (givenName || familyName) {
    return {
      firstName: givenName,
      lastName: familyName,
      displayName: fullName || `${givenName} ${familyName}`.trim(),
    }
  }
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' '),
    displayName: fullName.trim(),
  }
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
  const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const email = emailRaw || null
  const phoneRaw =
    typeof body.phone_number === 'string'
      ? body.phone_number.trim()
      : typeof body.mobile_number === 'string'
        ? body.mobile_number.trim()
        : ''
  const mobileNumber = phoneRaw || null
  const emailVerified = Boolean(body.email_verified)
  const connection =
    typeof body.connection === 'string' && body.connection.trim() ? body.connection.trim() : 'auth0'
  const orgId = typeof body.org_id === 'string' ? body.org_id.trim() : ''
  const role = normalizeRole(body.role)

  const rawFullName = typeof body.name === 'string' ? body.name.trim() : ''
  const rawGivenName = typeof body.given_name === 'string' ? body.given_name.trim() : ''
  const rawFamilyName = typeof body.family_name === 'string' ? body.family_name.trim() : ''
  const { firstName, lastName, displayName } = splitName(
    rawFullName || email || mobileNumber || '',
    rawGivenName,
    rawFamilyName
  )

  if (!userId || (!email && !mobileNumber)) {
    return res.status(400).json({ error: 'user_id and email (or phone_number) are required.' })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    // 1. Upsert canonical user (auth0_org_id nullable for pre-org registrations)
    await client.query(
      `INSERT INTO public.users (
         auth0_user_id,
         auth0_org_id,
         email,
         mobile_number,
         full_name,
         first_name,
         last_name,
         last_seen_at,
         updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
       ON CONFLICT (auth0_user_id) DO UPDATE
       SET auth0_org_id = COALESCE(public.users.auth0_org_id, EXCLUDED.auth0_org_id),
           email = COALESCE(EXCLUDED.email, public.users.email),
           mobile_number = COALESCE(EXCLUDED.mobile_number, public.users.mobile_number),
           full_name = CASE WHEN EXCLUDED.full_name <> '' THEN EXCLUDED.full_name ELSE public.users.full_name END,
           first_name = CASE WHEN EXCLUDED.first_name <> '' THEN EXCLUDED.first_name ELSE public.users.first_name END,
           last_name = CASE WHEN EXCLUDED.last_name <> '' THEN EXCLUDED.last_name ELSE public.users.last_name END,
           last_seen_at = NOW(),
           updated_at = NOW();`,
      [userId, orgId || null, email, mobileNumber, displayName, firstName, lastName]
    )

    // 2. Sync tenant-scoped credentials & membership only when an org exists
    if (orgId) {
      await client.query(
        `INSERT INTO public.user_credentials (
           auth0_org_id,
           auth0_user_id,
           email,
           mobile_number,
           email_verified,
           identity_provider,
           full_name,
           first_name,
           last_name,
           last_synced_at,
           updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
         ON CONFLICT (auth0_org_id, auth0_user_id) DO UPDATE
         SET email = COALESCE(EXCLUDED.email, public.user_credentials.email),
             mobile_number = COALESCE(EXCLUDED.mobile_number, public.user_credentials.mobile_number),
             email_verified = public.user_credentials.email_verified OR EXCLUDED.email_verified,
             identity_provider = EXCLUDED.identity_provider,
             full_name = CASE WHEN EXCLUDED.full_name <> '' THEN EXCLUDED.full_name ELSE public.user_credentials.full_name END,
             first_name = CASE WHEN EXCLUDED.first_name <> '' THEN EXCLUDED.first_name ELSE public.user_credentials.first_name END,
             last_name = CASE WHEN EXCLUDED.last_name <> '' THEN EXCLUDED.last_name ELSE public.user_credentials.last_name END,
             last_synced_at = NOW(),
             updated_at = NOW();`,
        [
          orgId,
          userId,
          email,
          mobileNumber,
          emailVerified,
          connection,
          displayName,
          firstName,
          lastName,
        ]
      )

      await client.query(
        `INSERT INTO public.org_members (
           auth0_org_id,
           auth0_user_id,
           role,
           status,
           full_name,
           first_name,
           last_name,
           updated_at
         )
         VALUES ($1, $2, $3::public.org_role, 'active'::public.member_status, $4, $5, $6, NOW())
         ON CONFLICT (auth0_org_id, auth0_user_id) DO UPDATE
         SET role = CASE
               WHEN public.org_members.role = 'owner'::public.org_role THEN public.org_members.role
               ELSE EXCLUDED.role
             END,
             full_name = CASE WHEN EXCLUDED.full_name <> '' THEN EXCLUDED.full_name ELSE public.org_members.full_name END,
             first_name = CASE WHEN EXCLUDED.first_name <> '' THEN EXCLUDED.first_name ELSE public.org_members.first_name END,
             last_name = CASE WHEN EXCLUDED.last_name <> '' THEN EXCLUDED.last_name ELSE public.org_members.last_name END,
             updated_at = NOW();`,
        [orgId, userId, role, displayName, firstName, lastName]
      )
    }

    await client.query('COMMIT')

    return res.status(200).json({
      status: 'synced',
      user_id: userId,
      tenant_id: orgId || null,
      role: orgId ? role : null,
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
