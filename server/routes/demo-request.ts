import { Router, type Request, type Response } from 'express'

const router = Router()

const SALES_INBOX = 'sales@easyops.co.za'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

router.post('/api/demo-request', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    name?: string
    email?: string
    company?: string
    size?: string
    plan?: string
    country?: string
    phone?: string
    message?: string
  }

  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const company = typeof body.company === 'string' ? body.company.trim() : ''
  const size = typeof body.size === 'string' ? body.size.trim() : ''
  const plan = typeof body.plan === 'string' ? body.plan.trim() : ''
  const country = typeof body.country === 'string' ? body.country.trim() : ''
  const phone = typeof body.phone === 'string' ? body.phone.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''

  if (!name || !email || !company || !size) {
    res.status(400).json({ error: 'name, email, company and size are required.' })
    return
  }

  const apiKey = process.env.RESEND_API_KEY
  if (!apiKey) {
    console.error('[demo-request] RESEND_API_KEY is not configured.')
    res.status(500).json({ error: 'Email service is not configured.' })
    return
  }

  const from = process.env.DEMO_REQUEST_FROM ?? 'EasyOps <admin@easyops.co.za>'

  const html = `
    <h2>New demo request</h2>
    <table cellpadding="6" style="border-collapse:collapse">
      <tr><td><strong>Name</strong></td><td>${escapeHtml(name)}</td></tr>
      <tr><td><strong>Work email</strong></td><td>${escapeHtml(email)}</td></tr>
      <tr><td><strong>Company</strong></td><td>${escapeHtml(company)}</td></tr>
      <tr><td><strong>Company size</strong></td><td>${escapeHtml(size)}</td></tr>
      <tr><td><strong>Plan of interest</strong></td><td>${escapeHtml(plan) || 'Not specified'}</td></tr>
      <tr><td><strong>Country</strong></td><td>${escapeHtml(country) || 'Not specified'}</td></tr>
      <tr><td><strong>Phone</strong></td><td>${escapeHtml(phone) || 'Not specified'}</td></tr>
      <tr><td valign="top"><strong>Message</strong></td><td>${escapeHtml(message) || '—'}</td></tr>
    </table>
  `

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [SALES_INBOX],
        reply_to: email,
        subject: `Demo request — ${company}`,
        html,
      }),
      signal: controller.signal,
    })

    if (!response.ok) {
      const detail = await response.text()
      console.error('[demo-request] Resend error:', response.status, detail)
      res.status(502).json({ error: 'Failed to send the demo request.' })
      return
    }

    res.status(200).json({ success: true })
  } catch (err) {
    console.error('[demo-request]', err)
    res.status(500).json({ error: 'Failed to send the demo request.' })
  } finally {
    clearTimeout(timer)
  }
})

export default router
