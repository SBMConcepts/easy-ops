import { Router, type Request, type Response } from 'express'

import {
  requireAuth,
  requireOrg,
  requirePermission,
  type AuthedRequest,
} from '../lib/auth-middleware.js'
import { supabaseAdmin } from '../lib/supabase-admin.js'
import { jobRoleToTier } from '../lib/rbac.js'
import { auth0RolesForAccessRole, createOrgInvitation } from '../lib/auth0-admin.js'
import { sendSms } from '../lib/sns.js'
import { E164_RE } from '../lib/phone.js'

const router = Router()

function appBaseUrl(): string {
  const configuredUrl =
    process.env.OIDC_BASE_URL ??
    process.env.APP_BASE_URL ??
    process.env.BASE_URL ??
    'http://localhost:5173'
  const url = new URL(configuredUrl)

  if (url.protocol === 'https:' && url.port === '80') {
    url.port = ''
  }

  return url.toString().replace(/\/$/, '')
}

function maskEmail(email: string | null): string | null {
  if (!email) return null
  const [local, domain] = email.split('@')
  if (!local || !domain) return '***'
  return `${local[0] ?? '*'}***@${domain}`
}

function maskPhone(phone: string | null): string | null {
  if (!phone) return null
  return phone.length <= 4 ? '****' : `${phone.slice(0, 3)}***${phone.slice(-2)}`
}

router.post(
  '/api/invitations',
  requireAuth,
  requireOrg,
  requirePermission('write:invitations'),
  async (req: AuthedRequest, res: Response) => {
    const orgId = req.orgId!

    const { data: organization, error: organizationErr } = await supabaseAdmin
      .from('organizations')
      .select('name, status')
      .eq('auth0_org_id', orgId)
      .maybeSingle()
    if (organizationErr) {
      console.error('POST /api/invitations org lookup failed:', organizationErr)
      res.status(500).json({ error: 'Failed to load organization.' })
      return
    }
    if (!organization) {
      res.status(404).json({ error: 'Organization not found.' })
      return
    }
    if (organization.status !== 'active') {
      res.status(409).json({ error: 'Complete organization setup before inviting members.' })
      return
    }

    const body = (req.body ?? {}) as {
      email?: string
      phone_number?: string
      mobile_number?: string
      role?: string
    }
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const rawPhone = body.phone_number ?? body.mobile_number
    const phoneNumber = typeof rawPhone === 'string' ? rawPhone.trim() : ''
    if (!email && !phoneNumber) {
      res.status(400).json({ error: 'email or phone_number is required.' })
      return
    }
    if (phoneNumber && !E164_RE.test(phoneNumber)) {
      res.status(400).json({ error: 'phone_number must be in E.164 format, e.g. +27821234567.' })
      return
    }

    const tier = jobRoleToTier(body.role)

    let revokeQuery = supabaseAdmin
      .from('invitations')
      .update({ revoked_at: new Date().toISOString() })
      .eq('auth0_org_id', orgId)
      .is('accepted_at', null)
      .is('revoked_at', null)
    revokeQuery = email
      ? revokeQuery.eq('email', email)
      : revokeQuery.eq('phone_number', phoneNumber)

    const { error: revokeErr } = await revokeQuery
    if (revokeErr) {
      console.error('POST /api/invitations revoke prior invites failed:', revokeErr)
      res.status(500).json({ error: 'Failed to update prior invitations.' })
      return
    }

    const { data: invitation, error } = await supabaseAdmin
      .from('invitations')
      .insert({
        auth0_org_id: orgId,
        email: email || null,
        phone_number: phoneNumber || null,
        role: tier,
        invited_by: req.auth?.sub,
      })
      .select('id, email, phone_number, role, token')
      .single()

    if (error || !invitation) {
      console.error('POST /api/invitations insert failed:', error)
      res.status(500).json({ error: 'Failed to create invitation.' })
      return
    }

    const revokeFailedInvite = async () => {
      const { error: cleanupErr } = await supabaseAdmin
        .from('invitations')
        .update({ revoked_at: new Date().toISOString() })
        .eq('id', invitation.id)
        .eq('auth0_org_id', orgId)
      if (cleanupErr) {
        console.error('POST /api/invitations cleanup revoke failed:', cleanupErr)
      }
    }

    if (email) {
      let auth0Roles: string[]
      try {
        auth0Roles = auth0RolesForAccessRole(tier)
      } catch (err) {
        await revokeFailedInvite()
        console.error('Auth0 role resolution failed:', err)
        res.status(503).json({ error: 'Auth0 organization admin role is unavailable.' })
        return
      }

      const inviterName = req.auth?.email || 'EasyOps'
      const clientId = process.env.AUTH0_CLIENT_ID
      if (!clientId) {
        await revokeFailedInvite()
        res.status(500).json({
          error: 'Auth0 client is not configured; the invitation email cannot be sent.',
        })
        return
      }

      let auth0InvitationId: string | null
      try {
        auth0InvitationId =
          (await createOrgInvitation({
            orgId,
            inviterName,
            inviteeEmail: email,
            clientId,
            roles: auth0Roles,
          })) ?? null
      } catch (err) {
        await revokeFailedInvite()
        console.error('Auth0 invitation send failed:', err)
        res.status(502).json({
          error: 'The invitation could not be delivered by email. Please retry.',
        })
        return
      }

      res.status(201).json({ success: true, invitationId: invitation.id, auth0InvitationId })
      return
    }

    const inviteUrl = `${appBaseUrl()}/accept-invite/${encodeURIComponent(invitation.token)}`
    const message = `You've been invited to join ${organization.name} on EasyOps. Tap to sign up: ${inviteUrl}`

    try {
      await sendSms(phoneNumber, message)
    } catch (err) {
      await revokeFailedInvite()
      console.error('Invitation SMS send failed:', err)
      res.status(502).json({
        error: 'The invitation SMS could not be sent. Please retry.',
      })
      return
    }

    res.status(201).json({ success: true, invitationId: invitation.id })
  }
)

router.get('/api/accept-invite/:token', async (req: Request, res: Response) => {
  const token = String(req.params.token || '').trim()
  if (!token) {
    res.status(400).json({ error: 'token is required.' })
    return
  }

  const { data: invitation, error } = await supabaseAdmin
    .from('invitations')
    .select('auth0_org_id, email, phone_number, accepted_at, revoked_at, expires_at')
    .eq('token', token)
    .maybeSingle()
  if (error) {
    console.error('GET /api/accept-invite/:token failed:', error)
    res.status(500).json({ error: 'Failed to validate invitation.' })
    return
  }
  if (
    !invitation ||
    invitation.accepted_at ||
    invitation.revoked_at ||
    new Date(invitation.expires_at) <= new Date()
  ) {
    res.status(404).json({ error: 'This invitation link is invalid or has expired.' })
    return
  }

  const { data: organization, error: orgErr } = await supabaseAdmin
    .from('organizations')
    .select('name, slug')
    .eq('auth0_org_id', invitation.auth0_org_id)
    .maybeSingle()
  if (orgErr) {
    console.error('GET /api/accept-invite/:token org lookup failed:', orgErr)
    res.status(500).json({ error: 'Failed to load organization details.' })
    return
  }

  res.json({
    valid: true,
    org_name: organization?.name ?? '',
    org_slug: organization?.slug ?? '',
    masked_email: maskEmail(invitation.email),
    masked_phone_number: maskPhone(invitation.phone_number),
  })
})

export default router
