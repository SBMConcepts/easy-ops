import crypto from 'crypto'
import { Router, Request, Response } from 'express'
import { Pool } from 'pg'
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

let pool: Pool | null = null

function getPgPool(): Pool | null {
  const connectionString = (
    process.env.SUPABASE_DATABASE_URL ||
    process.env.VITE_SUPABASE_DATABASE_URL ||
    process.env.DATABASE_URL ||
    ''
  ).trim()

  if (!connectionString) return null

  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
    })
  }
  return pool
}

function verifyPaystackSignature(rawBody: Buffer, providedSig: string, secret: string): boolean {
  if (!providedSig) return false
  const expectedHex = crypto.createHmac('sha512', secret).update(rawBody).digest('hex')
  const expectedBuf = Buffer.from(expectedHex, 'utf8')
  const providedBuf = Buffer.from(providedSig.trim(), 'utf8')
  if (expectedBuf.length !== providedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, providedBuf)
}

function buildEventKey(eventName: string, data: Record<string, unknown>, rawBody: Buffer): string {
  const idCandidate = data.id ?? data.reference ?? data.subscription_code
  if (idCandidate !== undefined && idCandidate !== null && String(idCandidate).trim() !== '') {
    return `${eventName}:${String(idCandidate).trim()}`
  }
  const digest = crypto.createHash('sha256').update(rawBody).digest('hex')
  return `${eventName}:sha256:${digest}`
}

function resolvePlanCode(data: Record<string, unknown>): string | null {
  const planObj = data.plan as { plan_code?: unknown } | undefined
  if (planObj && typeof planObj.plan_code === 'string' && planObj.plan_code.trim()) {
    return planObj.plan_code.trim()
  }
  if (typeof data.plan_code === 'string' && data.plan_code.trim()) {
    return data.plan_code.trim()
  }
  return null
}

function mapPlanToOrgPlan(
  planCode: string | null
): 'starter' | 'growth' | 'pro' | 'enterprise' | null {
  if (!planCode) return null
  const envMap: Array<[string | undefined, 'starter' | 'growth' | 'pro' | 'enterprise']> = [
    [process.env.PAYSTACK_PLAN_STARTER, 'starter'],
    [process.env.PAYSTACK_PLAN_GROWTH, 'growth'],
    [process.env.PAYSTACK_PLAN_PRO, 'pro'],
    [process.env.PAYSTACK_PLAN_ENTERPRISE, 'enterprise'],
  ]
  for (const [configuredCode, plan] of envMap) {
    if (configuredCode && configuredCode.trim() === planCode) {
      return plan
    }
  }
  const normalized = planCode.toLowerCase()
  if (normalized.includes('enterprise')) return 'enterprise'
  if (normalized.includes('pro')) return 'pro'
  if (normalized.includes('growth')) return 'growth'
  if (normalized.includes('starter')) return 'starter'
  return null
}

function resolveOrgId(data: Record<string, unknown>): string | null {
  const metadata = data.metadata as Record<string, unknown> | undefined
  if (metadata) {
    for (const key of ['org_id', 'auth0_org_id']) {
      const val = metadata[key]
      if (typeof val === 'string' && val.trim()) return val.trim()
    }
  }
  return null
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

// Paystack Webhook Handler (HMAC-SHA512 Verification + Idempotent Postgres Persistence)
export const handlePaystackWebhook = async (req: Request, res: Response) => {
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

  const event = (req.body ?? {}) as { event?: string; data?: Record<string, unknown> }
  const eventType =
    typeof event.event === 'string' && event.event.trim() ? event.event.trim() : 'unknown'
  const data = event.data && typeof event.data === 'object' ? event.data : {}
  const providerReference =
    typeof data.reference === 'string'
      ? data.reference
      : typeof data.subscription_code === 'string'
        ? data.subscription_code
        : null
  const eventKey = buildEventKey(eventType, data, rawBody)
  const resolvedOrgId = resolveOrgId(data)

  const dbPool = getPgPool()
  if (!dbPool) {
    console.warn('[Paystack Webhook]: Database URL not configured; skipping persistence.')
    return res.status(200).send('Webhook Processed')
  }

  let eventRowId: string | null = null
  const client = await dbPool.connect()

  try {
    await client.query('BEGIN')

    // 1. Idempotent event claim
    const insertResult = await client.query<{ id: string }>(
      `insert into public.billing_webhook_events (
         provider,
         event_key,
         event_type,
         auth0_org_id,
         provider_reference,
         payload
       )
       values ('paystack', $1, $2, $3, $4, $5::jsonb)
       on conflict (provider, event_key) do nothing
       returning id`,
      [eventKey, eventType, resolvedOrgId, providerReference, JSON.stringify(event)]
    )

    if (insertResult.rowCount === 0) {
      await client.query('COMMIT')
      return res.status(200).send('Duplicate Webhook Ignored')
    }

    eventRowId = insertResult.rows[0]?.id ?? null

    // 2. Resolve target organization if metadata omitted org_id
    let targetOrgId = resolvedOrgId
    if (!targetOrgId && providerReference) {
      const lookup = await client.query<{ auth0_org_id: string }>(
        `select auth0_org_id
           from public.organizations
          where metadata #>> '{paystack,last_reference}' = $1
          limit 1`,
        [providerReference]
      )
      targetOrgId = lookup.rows[0]?.auth0_org_id ?? null
    }

    // 3. Apply domain state transition
    const planCode = resolvePlanCode(data)
    const mappedPlan = mapPlanToOrgPlan(planCode)

    if (
      targetOrgId &&
      (eventType === 'charge.success' ||
        eventType === 'subscription.create' ||
        eventType === 'invoice.payment_succeeded')
    ) {
      await client.query(
        `update public.organizations
            set status = 'active'::public.org_status,
                plan = coalesce($2::public.org_plan, plan),
                metadata = jsonb_set(
                  jsonb_set(
                    coalesce(metadata, '{}'::jsonb),
                    '{paystack,last_event}',
                    to_jsonb($3::text),
                    true
                  ),
                  '{paystack,last_reference}',
                  to_jsonb(coalesce($4::text, metadata #>> '{paystack,last_reference}', '')),
                  true
                )
          where auth0_org_id = $1`,
        [targetOrgId, mappedPlan, eventType, providerReference]
      )
    } else if (
      targetOrgId &&
      (eventType === 'subscription.disable' ||
        eventType === 'subscription.not_renew' ||
        eventType === 'invoice.payment_failed')
    ) {
      await client.query(
        `update public.organizations
            set status = 'suspended'::public.org_status,
                metadata = jsonb_set(
                  coalesce(metadata, '{}'::jsonb),
                  '{paystack,last_event}',
                  to_jsonb($2::text),
                  true
                )
          where auth0_org_id = $1`,
        [targetOrgId, eventType]
      )
    }

    // 4. Mark webhook event processed
    await client.query(
      `update public.billing_webhook_events
          set auth0_org_id = coalesce($2, auth0_org_id),
              processed_at = now(),
              processing_error = null
        where id = $1`,
      [eventRowId, targetOrgId]
    )

    await client.query('COMMIT')
    return res.status(200).send('Webhook Processed')
  } catch (err: unknown) {
    await client.query('ROLLBACK').catch(() => {})
    const message = err instanceof Error ? err.message : String(err)
    console.error('[Paystack Webhook Error]:', err)

    if (eventRowId) {
      await client
        .query(
          `update public.billing_webhook_events
              set processing_error = left($2, 2000)
            where id = $1`,
          [eventRowId, message]
        )
        .catch(() => {})
    }

    return res.status(500).json({ error: 'Webhook processing failed.' })
  } finally {
    client.release()
  }
}

// Mounted at /api/billing/webhooks/paystack in app.ts via paystackWebhookRouter
router.post('/', handlePaystackWebhook)
router.post('/webhooks/paystack', handlePaystackWebhook)

export default router
