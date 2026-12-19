import { Router, Request, Response } from 'express'
import { requireAuth } from '../lib/auth-middleware.js'
import { ROLE_PERMISSIONS } from '../lib/permissions.js'

const router = Router()

const CLAIM_NS = (
  process.env.AUTH0_CLAIM_NS ||
  process.env.VITE_AUTH0_CLAIM_NS ||
  'https://app.easyops.co.za/'
)
  .trim()
  .replace(/\/?$/, '/')

function readClaimString(
  source: Record<string, unknown> | undefined,
  key: string,
  fallback: string
): string {
  const raw = source?.[`${CLAIM_NS}${key}`] ?? source?.[key]
  return typeof raw === 'string' && raw.trim() ? raw.trim() : fallback
}

router.get('/', requireAuth, (req: Request, res: Response) => {
  const user = req.user
  const oidcUser = req.oidc?.user as Record<string, unknown> | undefined

  if (!user || !oidcUser) {
    return res.status(401).json({ error: 'Unauthorized: Valid OIDC session required.' })
  }

  const orgName = readClaimString(oidcUser, 'org_name', 'EasyOps Workspace')
  const orgStatus = readClaimString(oidcUser, 'subscription_status', 'active').toLowerCase()
  const plan = readClaimString(oidcUser, 'plan', 'starter').toLowerCase()

  return res.status(200).json({
    id: user.id,
    auth0_user_id: user.auth0_user_id,
    auth0_org_id: user.auth0_org_id,
    email: user.email,
    full_name: user.name,
    org_name: orgName,
    org_status: orgStatus,
    plan,
    role: user.role,
    permissions: ROLE_PERMISSIONS[user.role] ?? [],
  })
})

export default router
