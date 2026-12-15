/**
 * Auth0 Action: Post-User-Registration
 * Trigger: Post User Registration
 *
 * Ensures default `app_metadata` (`role`, `auth0_org_id`, `org_id`) is persisted
 * in Auth0 via the Management API and synchronizes the newly created user with
 * EasyOps (`/api/auth/sync`).
 *
 * Required Secrets:
 *   AUTH0_DOMAIN
 *   AUTH0_M2M_CLIENT_ID
 *   AUTH0_M2M_CLIENT_SECRET
 *   BACKEND_URL
 *   AUTH0_SYNC_SECRET
 * Optional Secrets:
 *   AUTH0_MGMT_AUDIENCE (defaults to https://<AUTH0_DOMAIN>/api/v2/)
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

exports.onExecutePostUserRegistration = async (event, api) => {
  const domain = normalizeDomain(event.secrets && event.secrets.AUTH0_DOMAIN)
  const clientId = event.secrets && event.secrets.AUTH0_M2M_CLIENT_ID
  const clientSecret = event.secrets && event.secrets.AUTH0_M2M_CLIENT_SECRET
  const managementAudience =
    (event.secrets && event.secrets.AUTH0_MGMT_AUDIENCE) ||
    (domain ? `https://${domain}/api/v2/` : '')
  const backendUrl = event.secrets && event.secrets.BACKEND_URL
  const syncSecret = event.secrets && event.secrets.AUTH0_SYNC_SECRET

  const appMeta = event.user.app_metadata || {}
  const existingRole = appMeta.role || null
  const orgId =
    (event.organization && event.organization.id) || appMeta.auth0_org_id || appMeta.org_id || null

  const needsMetadataUpdate = !existingRole || (orgId && (!appMeta.auth0_org_id || !appMeta.org_id))

  if (needsMetadataUpdate && domain && clientId && clientSecret && managementAudience) {
    try {
      const tokenRes = await fetchWithTimeout(`https://${domain}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
          audience: managementAudience,
        }),
      })
      const tokenData = tokenRes.ok ? await tokenRes.json().catch(() => null) : null
      const mgmtToken = tokenData && tokenData.access_token

      if (mgmtToken) {
        const patch = {}
        if (!existingRole) patch.role = 'member'
        if (orgId) {
          if (!appMeta.auth0_org_id) patch.auth0_org_id = orgId
          if (!appMeta.org_id) patch.org_id = orgId
        }

        const patchRes = await fetchWithTimeout(
          `https://${domain}/api/v2/users/${encodeURIComponent(event.user.user_id)}`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${mgmtToken}`,
            },
            body: JSON.stringify({ app_metadata: patch }),
          }
        )
        if (!patchRes.ok) {
          const patchText = await patchRes.text().catch(() => '')
          console.error(
            `[post-registration] app_metadata PATCH failed: ${patchRes.status} ${patchText}`
          )
        }
      }
    } catch (err) {
      console.error(
        '[post-registration] app_metadata update error:',
        err && err.message ? err.message : err
      )
    }
  }

  if (!backendUrl || !syncSecret) {
    console.warn('[post-registration] BACKEND_URL or AUTH0_SYNC_SECRET not set — skipping sync')
    return
  }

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
        auth0_org_id: orgId,
        org_id: orgId,
        email: event.user.email,
        phone_number: event.user.phone_number,
        email_verified: event.user.email_verified === true,
        full_name: event.user.name || event.user.email || event.user.phone_number,
        avatar_url: event.user.picture || null,
        role: existingRole || 'member',
      }),
    })

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      console.error(`[post-registration] Sync failed: ${res.status} ${text}`)
    }
  } catch (err) {
    console.error('[post-registration] Sync fetch error:', err && err.message ? err.message : err)
  }
}
