/* eslint-disable @typescript-eslint/no-namespace */
import { Request, Response, NextFunction } from 'express'
import { OrgRole, Permission, ROLE_PERMISSIONS } from './permissions.js'
import { hasMinRole, normalizeRole } from './rbac.js'

const CLAIM_NS = (
  process.env.AUTH0_CLAIM_NS ||
  process.env.VITE_AUTH0_CLAIM_NS ||
  'https://app.easyops.co.za/'
)
  .trim()
  .replace(/\/?$/, '/')

export interface AuthenticatedUser {
  id: string
  email: string
  name: string
  role: OrgRole
  auth0_org_id: string
  auth0_user_id: string
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser
      orgId?: string
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.oidc || !req.oidc.isAuthenticated() || !req.oidc.user) {
    return res.status(401).json({ error: 'Unauthorized: Valid OIDC session required.' })
  }

  const oidcUser = req.oidc.user as Record<string, unknown>
  const sub = typeof oidcUser.sub === 'string' ? oidcUser.sub : ''
  const email = typeof oidcUser.email === 'string' ? oidcUser.email : ''

  if (!sub) {
    return res.status(401).json({ error: 'Unauthorized: Missing subject claim.' })
  }

  const roleClaim = oidcUser[`${CLAIM_NS}role`] ?? oidcUser.role
  const orgClaim = oidcUser[`${CLAIM_NS}org_id`] ?? oidcUser.org_id

  req.user = {
    id: sub,
    email,
    name: typeof oidcUser.name === 'string' && oidcUser.name ? oidcUser.name : email,
    role: normalizeRole(roleClaim),
    auth0_org_id: typeof orgClaim === 'string' ? orgClaim : '',
    auth0_user_id: sub,
  }

  return next()
}

export function requireOrg(req: Request, res: Response, next: NextFunction) {
  const orgId = req.user?.auth0_org_id?.trim()
  if (!orgId) {
    return res.status(400).json({ error: 'Missing organization context (auth0_org_id).' })
  }
  req.orgId = orgId
  return next()
}

export function requireRole(allowedRoles: OrgRole | readonly OrgRole[]) {
  const roleList: readonly OrgRole[] = Array.isArray(allowedRoles)
    ? allowedRoles
    : [allowedRoles as OrgRole]

  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized.' })
    }

    const permitted = roleList.some((required) => hasMinRole(req.user!.role, required))
    if (!permitted) {
      return res.status(403).json({
        error: `Forbidden: Requires role in [${roleList.join(', ')}].`,
      })
    }
    return next()
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized.' })
    }
    const userPermissions = ROLE_PERMISSIONS[req.user.role] ?? []
    if (!userPermissions.includes(permission)) {
      return res.status(403).json({
        error: `Forbidden: Missing required permission '${permission}'.`,
      })
    }
    return next()
  }
}

/**
 * Validates active subscription status before granting access to operational features.
 */
export function requireOperationalAccess(req: Request, res: Response, next: NextFunction) {
  const oidcUser = req.oidc?.user as Record<string, unknown> | undefined
  const rawStatus =
    oidcUser?.[`${CLAIM_NS}subscription_status`] ?? oidcUser?.subscription_status ?? 'active'
  const status = typeof rawStatus === 'string' ? rawStatus.toLowerCase() : 'active'

  if (['suspended', 'cancelled', 'canceled'].includes(status)) {
    return res.status(402).json({
      error: 'Payment Required: Organization subscription is inactive or suspended.',
      status,
    })
  }
  return next()
}
