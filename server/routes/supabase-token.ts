import crypto from 'crypto'
import { Router, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { requireAuth, requireOrg } from '../lib/auth-middleware.js'

const router = Router()

const TOKEN_TTL_SECONDS = 60 * 30 // 30 minutes

router.get('/', requireAuth, requireOrg, (req: Request, res: Response) => {
  const jwtSecret = process.env.SUPABASE_JWT_SECRET?.trim()
  if (!jwtSecret) {
    return res.status(500).json({
      error: 'Server misconfiguration: Missing SUPABASE_JWT_SECRET.',
    })
  }

  const user = req.user
  const orgId = req.orgId

  if (!user || !orgId) {
    return res.status(401).json({
      error: 'Unauthorized: Missing authenticated user or organization context.',
    })
  }

  const now = Math.floor(Date.now() / 1000)
  const expiresAt = now + TOKEN_TTL_SECONDS

  const payload = {
    aud: 'authenticated',
    role: 'authenticated',
    sub: user.auth0_user_id,
    email: user.email,
    auth0_org_id: orgId,
    auth0_user_id: user.auth0_user_id,
    user_role: user.role,
    jti: crypto.randomUUID(),
  }

  const token = jwt.sign(payload, jwtSecret, {
    algorithm: 'HS256',
    expiresIn: TOKEN_TTL_SECONDS,
  })

  res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  res.setHeader('Pragma', 'no-cache')

  return res.status(200).json({
    token,
    expires_at: expiresAt,
  })
})

export default router
