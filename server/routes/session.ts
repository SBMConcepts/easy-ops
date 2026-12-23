import { Router, Request, Response } from 'express'

const router = Router()

const CLAIM_NS = (
  process.env.AUTH0_CLAIM_NS ||
  process.env.VITE_AUTH0_CLAIM_NS ||
  'https://app.easyops.co.za/'
)
  .trim()
  .replace(/\/?$/, '/')

router.get('/', (req: Request, res: Response) => {
  if (!req.oidc || !req.oidc.isAuthenticated() || !req.user) {
    return res.status(200).json({ authenticated: false, isAuthenticated: false })
  }

  const oidcUser = req.oidc.user as Record<string, unknown> | undefined
  const rawOrgName = oidcUser?.[`${CLAIM_NS}org_name`] ?? oidcUser?.org_name ?? 'EasyOps Workspace'
  const rawStatus =
    oidcUser?.[`${CLAIM_NS}subscription_status`] ?? oidcUser?.subscription_status ?? 'active'

  const orgName =
    typeof rawOrgName === 'string' && rawOrgName.trim() ? rawOrgName.trim() : 'EasyOps Workspace'
  const status =
    typeof rawStatus === 'string' && rawStatus.trim() ? rawStatus.trim().toLowerCase() : 'active'

  return res.status(200).json({
    authenticated: true,
    isAuthenticated: true,
    user: req.user,
    organization: {
      id: req.user.auth0_org_id,
      auth0_org_id: req.user.auth0_org_id,
      name: orgName,
      status,
    },
  })
})

export default router
