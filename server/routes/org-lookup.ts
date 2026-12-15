import { Router, type Request, type Response } from 'express'

import { supabaseAdmin } from '../lib/supabase-admin.js'

const router = Router()

router.get('/api/org-lookup', async (req: Request, res: Response) => {
  const slug = typeof req.query.slug === 'string' ? req.query.slug.trim() : ''
  const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : ''
  const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : ''

  if (!slug && !email && !phone) {
    res.status(400).json({ error: 'Provide a slug, email, or phone query parameter.' })
    return
  }

  if (slug) {
    const { data, error } = await supabaseAdmin
      .from('organizations')
      .select('auth0_org_id, name, slug')
      .eq('slug', slug)
      .maybeSingle()
    if (error) {
      console.error('GET /api/org-lookup slug failed:', error)
      res.status(500).json({ error: 'Failed to look up organization.' })
      return
    }
    if (data) {
      res.json({ auth0_org_id: data.auth0_org_id, name: data.name, slug: data.slug })
      return
    }
  }

  if (email || phone) {
    let query = supabaseAdmin
      .from('users')
      .select('auth0_org_id')
      .order('created_at', { ascending: false })
      .limit(1)
    query = email ? query.eq('email', email) : query.eq('mobile_number', phone)
    const { data: matches, error: userErr } = await query
    if (userErr) {
      console.error('GET /api/org-lookup user query failed:', userErr)
      res.status(500).json({ error: 'Failed to look up organization.' })
      return
    }
    const orgId = matches?.[0]?.auth0_org_id
    if (orgId) {
      const { data: org, error: orgErr } = await supabaseAdmin
        .from('organizations')
        .select('auth0_org_id, name, slug')
        .eq('auth0_org_id', orgId)
        .maybeSingle()
      if (orgErr) {
        console.error('GET /api/org-lookup org query failed:', orgErr)
        res.status(500).json({ error: 'Failed to look up organization.' })
        return
      }
      if (org) {
        res.json({ auth0_org_id: org.auth0_org_id, name: org.name, slug: org.slug })
        return
      }
    }
  }

  res.status(404).json({ error: 'No organization found for the provided identifier.' })
})

export default router
