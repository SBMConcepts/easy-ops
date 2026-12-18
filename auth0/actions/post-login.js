/**
 * Handler that will be executed Post-Login in Auth0.
 * @param {Event} event - Details regarding the authentication event.
 * @param {PostLoginAPI} api - Interface to modify execution state.
 */
exports.onExecutePostLogin = async (event, api) => {
  const SYNC_ENDPOINT = 'https://api.easyops.co.za/webhooks/auth0/sync'
  const AUTH0_SYNC_SECRET = event.secrets.AUTH0_SYNC_SECRET

  const payload = {
    user_id: event.user.user_id,
    email: event.user.email,
    email_verified: event.user.email_verified,
    name: event.user.name,
    picture: event.user.picture,
    updated_at: event.user.updated_at,
    connection: event.connection.name,
  }

  try {
    const response = await fetch(SYNC_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': AUTH0_SYNC_SECRET,
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      console.error(`Auth0 Sync Webhook Failed: ${response.status} ${response.statusText}`)
    } else {
      const data = await response.json()
      // Optionally stamp custom user metadata onto ID & Access Tokens
      if (data.tenant_id) {
        api.idToken.setCustomClaim('https://app.easyops.co.za/tenant_id', data.tenant_id)
        api.accessToken.setCustomClaim('https://app.easyops.co.za/tenant_id', data.tenant_id)
      }
    }
  } catch (err) {
    console.error('Error invoking backend identity sync webhook:', err)
  }
}
