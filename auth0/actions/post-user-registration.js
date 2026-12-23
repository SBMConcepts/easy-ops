/**
 * Auth0 Post-User Registration Action: Initial Metadata Setup & Sync
 * @param {Event} event - User registration details.
 */
exports.onExecutePostUserRegistration = async (event) => {
  const apiBaseUrl = (
    event.secrets.API_BASE_URL ||
    event.secrets.APP_BASE_URL ||
    'https://app.easyops.co.za'
  ).replace(/\/+$/, '')
  const syncSecret = event.secrets.AUTH0_SYNC_SECRET?.trim()
  const syncEndpoint = `${apiBaseUrl}/api/auth/sync`

  if (!syncSecret) {
    console.error('AUTH0_SYNC_SECRET is not configured in Post-Registration Action secrets.')
    return
  }

  const givenName = event.user.given_name || ''
  const familyName = event.user.family_name || ''
  const fullName = event.user.name || `${givenName} ${familyName}`.trim()

  const payload = {
    event_type: 'user_registration',
    user_id: event.user.user_id,
    email: event.user.email,
    email_verified: Boolean(event.user.email_verified),
    given_name: givenName,
    family_name: familyName,
    name: fullName,
    connection: event.connection?.name,
    role: event.user.app_metadata?.role || 'member',
    created_at: new Date().toISOString(),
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
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    if (!response.ok) {
      const errorBody = await response.text().catch(() => '')
      console.error(`Registration sync failed (${response.status}): ${errorBody}`)
    }
  } catch (err) {
    console.error('Error executing Post-Registration webhook:', err)
  } finally {
    clearTimeout(timeoutId)
  }
}
