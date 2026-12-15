async function fetchWithTimeout(url, options, timeoutMs = 5000) {
  const controller = new AbortController()
  const timer = setTimeout(function () {
    controller.abort()
  }, timeoutMs)
  try {
    return await fetch(url, Object.assign({}, options, { signal: controller.signal }))
  } finally {
    clearTimeout(timer)
  }
}

exports.onExecutePostUserRegistration = async (event, api) => {
  var domain = event.secrets && event.secrets.AUTH0_DOMAIN
  var clientId = event.secrets && event.secrets.AUTH0_M2M_CLIENT_ID
  var clientSecret = event.secrets && event.secrets.AUTH0_M2M_CLIENT_SECRET
  var managementAudience = event.secrets && event.secrets.API_BASE_URL
  var backendUrl = event.secrets && event.secrets.BACKEND_URL
  var syncSecret = event.secrets && event.secrets.AUTH0_SYNC_SECRET

  var existingRole = event.user.app_metadata && event.user.app_metadata.role
  var orgId = event.organization && event.organization.id ? event.organization.id : null
  var needsMetadataUpdate =
    !existingRole || (orgId && !(event.user.app_metadata && event.user.app_metadata.org_id))

  if (needsMetadataUpdate && domain && clientId && clientSecret && managementAudience) {
    try {
      var tokenRes = await fetchWithTimeout('https://' + domain + '/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
          audience: managementAudience,
        }),
      })
      var tokenData = tokenRes.ok ? await tokenRes.json() : null
      var mgmtToken = tokenData && tokenData.access_token

      if (mgmtToken) {
        var patch = {}
        if (!existingRole) patch.role = 'member'
        if (orgId && !(event.user.app_metadata && event.user.app_metadata.org_id)) {
          patch.org_id = orgId
        }

        var patchRes = await fetchWithTimeout(
          'https://' + domain + '/api/v2/users/' + encodeURIComponent(event.user.user_id),
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer ' + mgmtToken,
            },
            body: JSON.stringify({ app_metadata: patch }),
          }
        )
        if (!patchRes.ok) {
          var patchText = await patchRes.text().catch(function () {
            return ''
          })
          console.error(
            '[post-registration] app_metadata PATCH failed: ' + patchRes.status + ' ' + patchText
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
    var normalizedBase = String(backendUrl).replace(/\/$/, '')
    var syncUrl = normalizedBase.endsWith('/api')
      ? normalizedBase + '/auth/sync'
      : normalizedBase + '/api/auth/sync'
    var res = await fetchWithTimeout(syncUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': syncSecret,
      },
      body: JSON.stringify({
        auth0_user_id: event.user.user_id,
        auth0_org_id: orgId,
        email: event.user.email,
        phone_number: event.user.phone_number,
        email_verified: event.user.email_verified === true,
        full_name: event.user.name,
        avatar_url: event.user.picture || null,
        org_id: orgId,
      }),
    })

    if (!res.ok) {
      var text = await res.text().catch(function () {
        return ''
      })
      console.error('[post-registration] Sync failed: ' + res.status + ' ' + text)
    }
  } catch (err) {
    console.error('[post-registration] Sync fetch error:', err && err.message ? err.message : err)
  }
}
