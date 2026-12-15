import { Router, type Response } from 'express'
import jwt from 'jsonwebtoken'

import { requireAuth, type AuthedRequest } from '../lib/auth-middleware.js'
import { AUTH0_CLAIM_NS } from '../lib/auth.js'

const router = Router()

function claimTokenIsUsable(token: string): boolean {
  try {
    const decoded = jwt.decode(token)
    return (
      !!decoded &&
      typeof decoded === 'object' &&
      typeof (decoded as Record<string, unknown>).sub === 'string' &&
      typeof (decoded as Record<string, unknown>).org_id === 'string'
    )
  } catch {
    return false
  }
}

router.get('/api/supabase-token', requireAuth, (req: AuthedRequest, res: Response) => {
  const claims = (req.oidc?.idTokenClaims ?? {}) as Record<string, unknown>
  const claimToken = claims[`${AUTH0_CLAIM_NS}supabase_jwt`] as string | undefined

  if (claimToken && claimTokenIsUsable(claimToken)) {
    res.json({ token: claimToken })
    return
  }

  const secret = process.env.SUPABASE_JWT_SECRET
  const sub = req.auth?.sub
  const orgId = req.auth?.org_id

  if (secret && sub && orgId) {
    const nowSec = Math.floor(Date.now() / 1000)
    const minted = jwt.sign(
      {
        sub,
        email: req.auth?.email ?? null,
        aud: 'authenticated',
        role: 'authenticated',
        org_id: orgId,
        iat: nowSec,
        exp: nowSec + 60 * 60,
      },
      secret,
      { algorithm: 'HS256' }
    )
    res.json({ token: minted })
    return
  }

  if (claimToken) {
    res.json({ token: claimToken })
    return
  }

  res.status(404).json({ error: 'No Supabase token available in session.' })
})

export default router
