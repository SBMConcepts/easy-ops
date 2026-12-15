import { Router, type Response } from 'express'

import {
  requireAuth,
  requireOrg,
  requirePermission,
  type AuthedRequest,
} from '../lib/auth-middleware.js'
import { supabaseAdmin } from '../lib/supabase-admin.js'

const router = Router()

const FULL_PAYROLL_PLANS = new Set(['pro', 'enterprise'])

const EXPORT_FORMATS = ['full', 'sage', 'xero', 'payspace', 'sars_emp201'] as const
type ExportFormat = (typeof EXPORT_FORMATS)[number]

function isExportFormat(value: unknown): value is ExportFormat {
  return typeof value === 'string' && (EXPORT_FORMATS as readonly string[]).includes(value)
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

router.post(
  '/api/payroll-export/generate',
  requireAuth,
  requireOrg,
  requirePermission('write:payroll_exports'),
  async (req: AuthedRequest, res: Response) => {
    const orgId = req.orgId!
    const body = (req.body ?? {}) as {
      period_start?: unknown
      period_end?: unknown
      format?: unknown
    }

    const periodStart = String(body.period_start ?? '')
    const periodEnd = String(body.period_end ?? '')
    if (!ISO_DATE.test(periodStart) || !ISO_DATE.test(periodEnd) || periodStart > periodEnd) {
      res.status(400).json({
        error:
          'period_start and period_end (YYYY-MM-DD) are required with period_start <= period_end.',
      })
      return
    }
    const format: ExportFormat = isExportFormat(body.format) ? body.format : 'full'

    const { data: org, error: orgErr } = await supabaseAdmin
      .from('organizations')
      .select('plan')
      .eq('auth0_org_id', orgId)
      .maybeSingle()
    if (orgErr) {
      console.error('POST /api/payroll-export/generate org lookup failed:', orgErr)
      res.status(500).json({ error: 'Failed to verify organization plan.' })
      return
    }
    if (!org || !FULL_PAYROLL_PLANS.has(String(org.plan))) {
      res.status(403).json({
        error: 'Payroll Export Pro requires a Business (Pro) or Enterprise plan.',
      })
      return
    }

    const supabaseUrl = process.env.SUPABASE_URL
    const fnSecret = process.env.PAYROLL_FN_SECRET
    if (!supabaseUrl || !fnSecret) {
      res.status(500).json({
        error: 'Payroll export service is not configured.',
      })
      return
    }

    try {
      const fnRes = await fetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/payroll-export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-payroll-secret': fnSecret },
        body: JSON.stringify({
          org_id: orgId,
          period_start: periodStart,
          period_end: periodEnd,
          format,
        }),
      })
      const payload = (await fnRes.json().catch(() => ({}))) as Record<string, unknown>
      if (!fnRes.ok) {
        res.status(fnRes.status).json({
          error: typeof payload.error === 'string' ? payload.error : 'Payroll export failed.',
        })
        return
      }
      res.json(payload)
    } catch (err) {
      console.error('POST /api/payroll-export/generate unreachable:', err)
      res.status(502).json({ error: 'Payroll export service is currently unreachable.' })
    }
  }
)

router.get(
  '/api/payroll-export/runs',
  requireAuth,
  requireOrg,
  requirePermission('read:payroll_exports'),
  async (req: AuthedRequest, res: Response) => {
    const orgId = req.orgId!
    const parsedLimit = Number(req.query.limit)
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 200) : 50

    const { data, error } = await supabaseAdmin
      .from('payroll_export_runs')
      .select('*')
      .eq('auth0_org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error) {
      console.error('GET /api/payroll-export/runs failed:', error)
      res.status(500).json({ error: 'Failed to load payroll export history.' })
      return
    }
    res.json({ runs: data ?? [] })
  }
)

export default router
