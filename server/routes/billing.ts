import crypto from 'crypto'
import { Router, Request, Response } from 'express'
import { requireAuth, requireOrg, requireRole } from '../lib/auth-middleware.js'
import type { RequestWithRawBody } from '../app.js'

const router = Router()

const APP_BASE_URL = (
  process.env.APP_BASE_URL ||
  process.env.BASE_URL ||
  'https://app.easyops.co.za'
)
  .trim()
  .replace(/\/+$/, '')

function verifyPaystackSignature(rawBody: Buffer, providedSig: string, secret: string): boolean {
  if (!providedSig) return false
  const expectedHex = crypto.createHmac('sha512', secret).update(rawBody).digest('hex')
  const expectedBuf = Buffer.from(expectedHex, 'utf8')
  const providedBuf = Buffer.from(providedSig.trim(), 'utf8')
  if (expectedBuf.length !== providedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, providedBuf)
}

// Initialize Paystack Checkout (ZAR)
router.post(
  '/checkout',
  requireAuth,
  requireOrg,
  requireRole(['owner', 'admin']),
  async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>
    const planCode = typeof body.plan_code === 'string' ? body.plan_code.trim() : ''
    if (!planCode) {
      return res.status(400).json({ error: 'plan_code is required.' })
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim()
    if (!secretKey) {
      return res
        .status(500)
        .json({ error: 'Server misconfiguration: Missing PAYSTACK_SECRET_KEY.' })
    }

    const callbackUrl = `${APP_BASE_URL}/app/workspace/billing?checkout=complete`

    try {
      const response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: req.user!.email,
          plan: planCode,
          currency: 'ZAR',
          callback_url: callbackUrl,
          metadata: {
            org_id: req.orgId,
            auth0_user_id: req.user!.auth0_user_id,
          },
        }),
      })

      const data = (await response.json()) as {
        status?: boolean
        message?: string
        data?: { authorization_url?: string; reference?: string; access_code?: string }
      }

      if (!response.ok || !data.status || !data.data?.authorization_url) {
        return res.status(502).json({
          error: data.message || 'Failed to initialize Paystack checkout.',
        })
      }

      return res.status(200).json({
        status: 'initialized',
        authorization_url: data.data.authorization_url,
        reference: data.data.reference,
        callback_url: callbackUrl,
      })
    } catch (err: unknown) {
      console.error('[Paystack Checkout Error]:', err)
      return res.status(500).json({ error: 'Unable to initialize checkout session.' })
    }
  }
)

// Paystack Webhook Handler (HMAC-SHA512 Verification against rawBody)
export const handlePaystackWebhook = (req: Request, res: Response) => {
  const secret = process.env.PAYSTACK_SECRET_KEY?.trim()
  if (!secret) {
    return res.status(500).json({ error: 'Server misconfiguration: Missing PAYSTACK_SECRET_KEY.' })
  }

  const signature = req.headers['x-paystack-signature']
  if (typeof signature !== 'string') {
    return res.status(401).send('Missing signature')
  }

  const rawBody = (req as RequestWithRawBody).rawBody
  if (!rawBody) {
    return res.status(400).send('Missing raw request body')
  }

  if (!verifyPaystackSignature(rawBody, signature, secret)) {
    return res.status(401).send('Invalid signature')
  }

  const event = req.body as { event?: string; data?: Record<string, unknown> }
  console.log(`[Paystack Webhook Verified]: ${event?.event ?? 'unknown'}`)

  // TODO: Dispatch idempotent subscription/org status updates (e.g., charge.success, subscription.disable)
  return res.status(200).send('Webhook Processed')
}

// Mounted at /api/billing/webhooks/paystack in app.ts via paystackWebhookRouter
router.post('/', handlePaystackWebhook)
router.post('/webhooks/paystack', handlePaystackWebhook)

export default router
