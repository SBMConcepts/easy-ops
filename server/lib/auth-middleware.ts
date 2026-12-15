import type { NextFunction, Request, Response } from 'express'

import { AUTH0_CLAIM_NS, type Auth0Claims } from './auth.js'
import { hasRequiredRole, type AccessRole } from './rbac.js'
import { roleHasPermission, type Permission } from './permissions.js'
import { findActiveOrgMember } from './org-members.js'
import { supabaseAdmin } from './supabase-admin.js'

export interface AuthedRequest extends Request {
  auth?: Auth0Claims
  orgId?: string
  memberRole?: string | null
}

function extractOrgId(claims: Record<string, unknown>): string | undefined {
  return (
    (claims[`${AUTH0_CLAIM_NS}auth0_org_id`] as string | undefined) ??
    (claims[`${AUTH0_CLAIM_NS}org_id`] as string | undefined) ??
    (claims['auth0_org_id'] as string | undefined) ??
    (claims['org_id'] as string | undefined)
  )
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const oidc = req.oidc
  if (!oidc || !oidc.isAuthenticated()) {
    res.status(401).json({ error: 'Not authenticated.' })
    return
  }

  const claims = (oidc.idTokenClaims ?? oidc.user ?? {}) as Record<string, unknown>
  const orgId = extractOrgId(claims)
  const role =
    (claims[`${AUTH0_CLAIM_NS}role`] as string | undefined) ??
    (claims['role'] as string | undefined)

  req.auth = {
    ...(claims as Auth0Claims),
    sub: (oidc.user?.sub ?? claims['sub']) as string,
    email: (oidc.user?.email ?? claims['email']) as string | undefined,
    org_id: orgId,
    auth0_org_id: orgId,
    role,
  }
  next()
}

export function requireOrg(req: AuthedRequest, res: Response, next: NextFunction): void {
  const orgId = req.auth?.org_id
  if (!orgId) {
    res.status(403).json({ error: 'No organization context on this session.' })
    return
  }
  req.orgId = orgId
  next()
}

async function resolveMemberRole(req: AuthedRequest): Promise<string | null> {
  if (req.memberRole !== undefined) return req.memberRole
  const sub = req.auth?.sub
  const orgId = req.orgId ?? req.auth?.org_id
  if (!sub || !orgId) {
    req.memberRole = null
    return null
  }

  const member = await findActiveOrgMember(orgId, sub)
  const role = member && member.status === 'active' ? (member.role ?? null) : null
  req.memberRole = role
  return role
}

export function requireRole(minRole: AccessRole) {
  return async (req: AuthedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = await resolveMemberRole(req)
      if (!hasRequiredRole(role, minRole)) {
        res.status(403).json({ error: `Requires '${minRole}' access or higher.` })
        return
      }
      next()
    } catch (err) {
      console.error('requireRole failed:', err)
      res.status(500).json({ error: 'Failed to verify membership role.' })
    }
  }
}

export function requirePermission(permission: Permission) {
  return async (req: AuthedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = await resolveMemberRole(req)
      if (!roleHasPermission(role, permission)) {
        res.status(403).json({ error: `Requires '${permission}' permission.` })
        return
      }
      next()
    } catch (err) {
      console.error('requirePermission failed:', err)
      res.status(500).json({ error: 'Failed to verify permission.' })
    }
  }
}

export function requireAnyPermission(...permissions: Permission[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = await resolveMemberRole(req)
      if (!permissions.some((p) => roleHasPermission(role, p))) {
        res.status(403).json({ error: `Requires one of: ${permissions.join(', ')}.` })
        return
      }
      next()
    } catch (err) {
      console.error('requireAnyPermission failed:', err)
      res.status(500).json({ error: 'Failed to verify permission.' })
    }
  }
}

export function requireAllPermissions(...permissions: Permission[]) {
  return async (req: AuthedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      const role = await resolveMemberRole(req)
      if (!permissions.every((p) => roleHasPermission(role, p))) {
        res.status(403).json({ error: `Requires all of: ${permissions.join(', ')}.` })
        return
      }
      next()
    } catch (err) {
      console.error('requireAllPermissions failed:', err)
      res.status(500).json({ error: 'Failed to verify permission.' })
    }
  }
}

export async function requireOperationalAccess(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.oidc?.isAuthenticated()) {
      res.status(401).json({ error: 'Not authenticated.' })
      return
    }

    const claims = (req.oidc.idTokenClaims ?? req.oidc.user ?? {}) as Record<string, unknown>
    const orgId = req.orgId ?? req.auth?.org_id ?? extractOrgId(claims)
    if (!orgId) {
      res.status(403).json({ error: 'No organization context on this session.' })
      return
    }
    req.orgId = orgId

    const { data, error } = await supabaseAdmin
      .from('subscriptions')
      .select('billing_state, access_ends_at')
      .eq('auth0_org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw error

    const accessEndsAt = data?.access_ends_at ? new Date(data.access_ends_at).getTime() : null
    const hasAccess =
      data?.billing_state === 'active' ||
      data?.billing_state === 'past_due' ||
      (data?.billing_state === 'trial' && accessEndsAt === null) ||
      (accessEndsAt !== null && accessEndsAt > Date.now())
    if (!hasAccess) {
      res.status(402).json({
        error: 'An active subscription is required to use operational features.',
        code: 'billing_required',
      })
      return
    }
    next()
  } catch (err) {
    console.error('requireOperationalAccess failed:', err)
    res.status(500).json({ error: 'Failed to verify subscription access.' })
  }
}
