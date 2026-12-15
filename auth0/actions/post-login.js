/**
 * Auth0 Action: Post-Login
 * Trigger: Login / Post Login — place AFTER account-linking.js in the flow.
 *
 * Syncs the authenticated user with EasyOps (`/api/auth/sync`), stamps custom
 * namespace claims (`role`, `auth0_org_id`) on both ID and Access tokens,
 * and mints a short-lived HS256 Supabase JWT on the ID token.
 *
 * Required Secrets:
 *   BACKEND_URL           Public EasyOps backend/worker URL (e.g. https://app.easyops.co.za)
 *   AUTH0_SYNC_SECRET     Shared x-api-key accepted by /api/auth/sync
 *   SUPABASE_JWT_SECRET   Supabase JWT secret for HS256 token minting
 */

const jwt = require('jsonwebtoken')

const CLAIM_NS = 'https://easyops.us.auth0.com/'

async function fetchWithTimeout(url, options, timeoutMs = 5000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

exports.onExecutePostLogin = async (event, api) => {
  const appMeta = event.user.app_metadata || {}
  const orgIdFromContext =
    (event.organization && event.organization.id) || appMeta.auth0_org_id || appMeta.org_id || null
  const fallbackRole = appMeta.role || null

  const backendUrl = event.secrets && event.secrets.BACKEND_URL
  const syncSecret = event.secrets && event.secrets.AUTH0_SYNC_SECRET

  let role = fallbackRole
  let orgId = orgIdFromContext

  if (!backendUrl || !syncSecret) {
    console.warn('[post-login] BACKEND_URL or AUTH0_SYNC_SECRET not set — using fallback role/org')
  } else {
    try {
      const normalizedBase = String(backendUrl).replace(/\/$/, '')
      const syncUrl = normalizedBase.endsWith('/api')
        ? `${normalizedBase}/auth/sync`
        : `${normalizedBase}/api/auth/sync`

      const res = await fetchWithTimeout(syncUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': syncSecret,
        },
        body: JSON.stringify({
          auth0_user_id: event.user.user_id,
          email: event.user.email,
          phone_number: event.user.phone_number,
          email_verified: event.user.email_verified === true,
          full_name: event.user.name || event.user.email || event.user.phone_number,
          avatar_url: event.user.picture || null,
          auth0_org_id: orgId,
          role: fallbackRole,
        }),
      })

      if (res.ok) {
        const data = await res.json().catch(() => null)
        if (data && data.role) role = data.role
        if (data && (data.auth0_org_id || data.org_id)) {
          orgId = data.auth0_org_id || data.org_id
        }
      } else {
        const text = await res.text().catch(() => '')
        console.error(`[post-login] Sync failed: ${res.status} ${text}`)
      }
    } catch (err) {
      console.error('[post-login] Sync fetch error:', err && err.message ? err.message : err)
    }
  }

  if (role) {
    api.idToken.setCustomClaim(`${CLAIM_NS}role`, role)
    api.accessToken.setCustomClaim(`${CLAIM_NS}role`, role)
  }

  if (orgId) {
    api.idToken.setCustomClaim(`${CLAIM_NS}auth0_org_id`, orgId)
    api.accessToken.setCustomClaim(`${CLAIM_NS}auth0_org_id`, orgId)
  }

  const supabaseJwtSecret = event.secrets && event.secrets.SUPABASE_JWT_SECRET
  if (!supabaseJwtSecret) {
    console.warn('[post-login] SUPABASE_JWT_SECRET not set — skipping supabase_jwt mint')
  } else {
    const nowSec = Math.floor(Date.now() / 1000)
    const supabaseJwt = jwt.sign(
      {
        sub: event.user.user_id,
        email: event.user.email,
        phone: event.user.phone_number,
        aud: 'authenticated',
        role: 'authenticated',
        org_id: orgId || null,
        user_role: role || null,
        iat: nowSec,
        exp: nowSec + 60 * 60,
      },
      supabaseJwtSecret,
      { algorithm: 'HS256' }
    )
    api.idToken.setCustomClaim(`${CLAIM_NS}supabase_jwt`, supabaseJwt)
  }
}
