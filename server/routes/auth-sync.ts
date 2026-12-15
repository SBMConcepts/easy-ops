import { timingSafeEqual } from 'node:crypto'
import { Router, type Request, type Response } from 'express'

import { supabaseAdmin } from '../lib/supabase-admin.js'
import { jobRoleToTier, type AccessRole } from '../lib/rbac.js'
import { permissionsForRole } from '../lib/permissions.js'
import { findActiveOrgMember } from '../lib/org-members.js'

const router = Router()

function hasValidSyncKey(req: Request, secret: string | undefined): boolean {
  const header = req.header('x-api-key')
  if (!secret || !header) return false
  const a = Buffer.from(header, 'utf8')
  const b = Buffer.from(secret, 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}

router.post('/api/auth/sync', async (req: Request, res: Response) => {
  const secret = process.env.AUTH0_SYNC_SECRET
  if (!hasValidSyncKey(req, secret)) {
    res.status(401).json({ error: 'Invalid sync credentials.' })
    return
  }

  const body = (req.body ?? {}) as {
    auth0_user_id?: string
    auth0_org_id?: string
    email?: string
    phone_number?: string
    email_verified?: boolean
    full_name?: string
    avatar_url?: string | null
    role?: string | null
  }

  if (!body.auth0_user_id || (!body.email && !body.phone_number)) {
    res.status(400).json({ error: 'auth0_user_id and (email or phone_number) are required.' })
    return
  }

  const auth0_org_id = typeof body.auth0_org_id === 'string' ? body.auth0_org_id.trim() : ''
  if (!auth0_org_id) {
    res.status(400).json({ error: 'auth0_org_id is required.' })
    return
  }

  const provider = body.auth0_user_id.split('|')[0]
  const isDatabaseUser = provider === 'auth0'
  const email =
    body.email && (isDatabaseUser || body.email_verified === true)
      ? body.email.trim().toLowerCase()
      : null
  const phoneNumber =
    body.phone_number && (isDatabaseUser || provider === 'sms') ? body.phone_number.trim() : null
  const full_name = typeof body.full_name === 'string' ? body.full_name.trim() : ''

  if (!email && !phoneNumber) {
    res.status(403).json({ error: 'A verified email or phone number is required.' })
    return
  }

  const identifierFilter = [
    email ? `email.eq.${email}` : null,
    phoneNumber ? `phone_number.eq.${phoneNumber}` : null,
  ]
    .filter(Boolean)
    .join(',')

  const nowIso = new Date().toISOString()

  const { data: invite, error: inviteErr } = await supabaseAdmin
    .from('invitations')
    .select('id, role')
    .eq('auth0_org_id', auth0_org_id)
    .or(identifierFilter)
    .is('accepted_at', null)
    .is('revoked_at', null)
    .gt('expires_at', nowIso)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (inviteErr) {
    console.error('POST /api/auth/sync invitation lookup failed:', inviteErr)
    res.status(500).json({ error: 'Failed to verify invitation.' })
    return
  }

  let existingMember
  try {
    existingMember = await findActiveOrgMember(auth0_org_id, body.auth0_user_id)
  } catch (err) {
    console.error('POST /api/auth/sync membership lookup failed:', err)
    res.status(500).json({ error: 'Failed to verify membership.' })
    return
  }

  if (!invite && !existingMember) {
    res.status(403).json({ error: 'No active membership or valid invitation was found.' })
    return
  }

  // Preserve existing active membership role; use the invitation role on first enrollment.
  const role: AccessRole = existingMember
    ? jobRoleToTier(existingMember.role)
    : jobRoleToTier(invite?.role)

  const { data: identity, error: identityErr } = await supabaseAdmin
    .from('users')
    .upsert(
      {
        auth0_user_id: body.auth0_user_id,
        auth0_org_id,
        email,
        full_name,
        avatar_url: body.avatar_url ?? null,
        last_seen_at: nowIso,
        updated_at: nowIso,
        ...(phoneNumber ? { mobile_number: phoneNumber } : {}),
      },
      { onConflict: 'auth0_user_id' }
    )
    .select('auth0_user_id')
    .single()

  if (identityErr || !identity) {
    console.error('POST /api/auth/sync users upsert failed:', identityErr)
    res.status(500).json({ error: 'Failed to sync user profile.' })
    return
  }

  if (!isDatabaseUser) {
    const { error: credentialsErr } = await supabaseAdmin.from('user_credentials').upsert(
      {
        auth0_user_id: body.auth0_user_id,
        auth0_org_id,
        email,
        full_name,
        email_verified: email !== null,
        phone_verified: phoneNumber !== null,
        identity_provider: provider,
        last_synced_at: nowIso,
        updated_at: nowIso,
        ...(phoneNumber ? { mobile_number: phoneNumber } : {}),
      },
      { onConflict: 'auth0_user_id' }
    )
    if (credentialsErr) {
      console.error('POST /api/auth/sync user_credentials upsert failed:', credentialsErr)
      res.status(500).json({ error: 'Failed to sync user credentials.' })
      return
    }
  }

  const { data: member, error: memberErr } = await supabaseAdmin
    .from('org_members')
    .upsert(
      {
        auth0_org_id,
        auth0_user_id: body.auth0_user_id,
        full_name,
        role,
        status: 'active',
        updated_at: nowIso,
      },
      { onConflict: 'auth0_org_id,auth0_user_id' }
    )
    .select('id')
    .single()

  if (memberErr || !member) {
    console.error('POST /api/auth/sync org_members upsert failed:', memberErr)
    res.status(500).json({ error: 'Failed to sync organization membership.' })
    return
  }

  if (invite) {
    const { error: acceptErr } = await supabaseAdmin
      .from('invitations')
      .update({ accepted_at: nowIso, accepted_member_id: member.id })
      .eq('id', invite.id)
      .eq('auth0_org_id', auth0_org_id)
      .is('accepted_at', null)

    if (acceptErr) {
      console.error('POST /api/auth/sync invitation accept failed:', acceptErr)
    }
  }

  res.json({ ok: true, role, permissions: permissionsForRole(role) })
})

export default router
