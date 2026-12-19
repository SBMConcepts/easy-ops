/**
 * Auth0 Post-Login Action: Identity Synchronization & Claim Stamping
 * @param {Event} event - Details regarding the authentication event.
 * @param {PostLoginAPI} api - Interface to modify execution state.
 */
exports.onExecutePostLogin = async (event, api) => {
  const apiBaseUrl = (event.secrets.API_BASE_URL || 'https://app.easyops.co.za').replace(/\/+$/, '')
  const syncSecret = event.secrets.AUTH0_SYNC_SECRET
  const syncEndpoint = `${apiBaseUrl}/api/auth/sync`

  if (!syncSecret) {
    console.error('AUTH0_SYNC_SECRET is not configured in Action secrets.')
    return
  }

  const orgId = event.organization?.id || event.user.app_metadata?.default_org_id || null
  let userRole = event.user.app_metadata?.role || 'member'
  let activeOrgId = orgId

  const syncPayload = {
    user_id: event.user.user_id,
    email: event.user.email,
    email_verified: event.user.email_verified,
    name:
      event.user.name || `${event.user.given_name || ''} ${event.user.family_name || ''}`.trim(),
    picture: event.user.picture,
    updated_at: event.user.updated_at,
    connection: event.connection?.name,
    org_id: orgId,
    role: userRole,
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 4000)

  try {
    const response = await fetch(syncEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': syncSecret,
      },
      body: JSON.stringify(syncPayload),
      signal: controller.signal,
    })

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '')
      console.error(`Identity sync failed (${response.status}): ${errorBody}`)
    } else {
      const syncResult = await response.json().catch(() => ({}))
      activeOrgId = syncResult.tenant_id || syncResult.org_id || activeOrgId
      userRole = syncResult.role || userRole
    }
  } catch (err) {
    console.error('Error executing Post-Login sync webhook:', err)
  } finally {
    clearTimeout(timeoutId)
  }

  // Stamp namespaced claims for SPA + API authorization
  if (activeOrgId) {
    api.idToken.setCustomClaim('https://app.easyops.co.za/tenant_id', activeOrgId)
    api.accessToken.setCustomClaim('https://app.easyops.co.za/tenant_id', activeOrgId)

    // Stamp on accessToken (and idToken if needed) for downstream RLS/DB policies
    api.accessToken.setCustomClaim('https://app.easyops.co.za/auth0_org_id', activeOrgId)
    api.idToken.setCustomClaim('https://app.easyops.co.za/auth0_org_id', activeOrgId)
  }

  api.idToken.setCustomClaim('https://app.easyops.co.za/role', userRole)
  api.accessToken.setCustomClaim('https://app.easyops.co.za/role', userRole)
}
