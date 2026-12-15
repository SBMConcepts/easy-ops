/**
 * Auth0 Action: Account Linking
 * Trigger: Login / Post Login — place BEFORE post-login.js in the flow.
 *
 * Links a verified Google OAuth2 login onto an existing verified custom-database
 * (`auth0|<uuid>`) user so `sub` remains `auth0|<uuid>` and matches public.users.
 *
 * Required Secrets:
 *   AUTH0_DOMAIN
 *   AUTH0_M2M_CLIENT_ID
 *   AUTH0_M2M_CLIENT_SECRET
 * (Management API permissions: read:users, update:users)
 */

async function fetchWithTimeout(url, options, timeoutMs = 5000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function normalizeDomain(rawDomain) {
  return String(rawDomain || '')
    .replace(/^https?:\/\//i, '')
    .replace(/\/$/, '')
    .trim()
}

exports.onExecutePostLogin = async (event, api) => {
  const user = event.user
  const identity = user.identities && user.identities[0]

  // Only link first-time verified Google logins onto an existing custom-db account.
  if (!identity || identity.provider !== 'google-oauth2') return
  if ((user.identities || []).length > 1) return
  if (!user.email || user.email_verified !== true) return

  const domain = normalizeDomain(event.secrets && event.secrets.AUTH0_DOMAIN)
  const clientId = event.secrets && event.secrets.AUTH0_M2M_CLIENT_ID
  const clientSecret = event.secrets && event.secrets.AUTH0_M2M_CLIENT_SECRET
  if (!domain || !clientId || !clientSecret) {
    console.warn('[account-linking] Management API secrets not set — skipping')
    return
  }

  try {
    const tokenRes = await fetchWithTimeout(`https://${domain}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
        audience: `https://${domain}/api/v2/`,
      }),
    })
    if (!tokenRes.ok) {
      console.error(`[account-linking] Token request failed: ${tokenRes.status}`)
      return
    }

    const { access_token: token } = await tokenRes.json()
    if (!token) return

    const headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    }

    const lookup = await fetchWithTimeout(
      `https://${domain}/api/v2/users-by-email?email=${encodeURIComponent(user.email)}`,
      { headers }
    )
    if (!lookup.ok) {
      console.error(`[account-linking] User lookup failed: ${lookup.status}`)
      return
    }

    const matches = await lookup.json()
    if (!Array.isArray(matches)) return

    const primary = matches.find(
      (u) => u.user_id !== user.user_id && u.email_verified === true && /^auth0\|/.test(u.user_id)
    )
    if (!primary) return

    const link = await fetchWithTimeout(
      `https://${domain}/api/v2/users/${encodeURIComponent(primary.user_id)}/identities`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          provider: identity.provider,
          user_id: String(identity.user_id),
        }),
      }
    )
    if (!link.ok) {
      const detail = await link.text().catch(() => '')
      console.error(`[account-linking] Link failed: ${link.status} ${detail}`)
      return
    }

    api.authentication.setPrimaryUser(primary.user_id)
  } catch (err) {
    console.error('[account-linking] error:', err && err.message ? err.message : err)
  }
}
