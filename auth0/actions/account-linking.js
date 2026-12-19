const { ManagementClient } = require('auth0')

/**
 * Auth0 Post-Login Action: Safe Automatic Account Linking for Google OAuth2
 * @param {Event} event - Authentication event data.
 * @param {PostLoginAPI} api - Interface to modify execution state.
 */
exports.onExecutePostLogin = async (event, api) => {
  const email = event.user.email
  const connectionName = event.connection?.name

  if (!email || connectionName !== 'google-oauth2') {
    return
  }

  // Confirm the google-oauth2 identity itself is marked email-verified
  const currentIdentity = event.user.identities?.find(
    (id) => id.connection === 'google-oauth2' || event.user.user_id.startsWith(`${id.provider}|`)
  )
  if (!event.user.email_verified || currentIdentity?.isSocial === false) {
    return
  }

  const domain = event.secrets.AUTH0_DOMAIN
  const clientId = event.secrets.AUTH0_CLIENT_ID
  const clientSecret = event.secrets.AUTH0_CLIENT_SECRET

  if (!domain || !clientId || !clientSecret) {
    console.error('Missing Auth0 Management API Action secrets.')
    return
  }

  const [provider, ...rest] = event.user.user_id.split('|')
  const secondaryUserId = rest.join('|')
  if (!provider || !secondaryUserId || provider === 'auth0') {
    return
  }

  const management = new ManagementClient({
    domain,
    clientId,
    clientSecret,
  })

  try {
    // Prefer usersByEmail / getUsersByEmail depending on SDK version; normalize response shape
    const rawResult =
      typeof management.usersByEmail?.getByEmail === 'function'
        ? await management.usersByEmail.getByEmail({ email })
        : await management.users.getByEmail(email)

    const candidates = Array.isArray(rawResult)
      ? rawResult
      : Array.isArray(rawResult?.data)
        ? rawResult.data
        : []

    const primaryUsers = candidates.filter(
      (u) =>
        typeof u.user_id === 'string' &&
        u.user_id.startsWith('auth0|') &&
        u.email_verified === true &&
        u.user_id !== event.user.user_id
    )

    if (primaryUsers.length === 0) {
      return
    }

    // Refuse silent auto-linking if multiple primary DB accounts share the email
    if (primaryUsers.length > 1) {
      console.warn(`Multiple primary auth0 accounts found for ${email}; skipping auto-link.`)
      return
    }

    const primaryUser = primaryUsers[0]
    const alreadyLinked = primaryUser.identities?.some(
      (id) => id.provider === provider && String(id.user_id) === secondaryUserId
    )

    if (alreadyLinked) {
      return
    }

    if (typeof management.users.link === 'function') {
      await management.users.link(
        { id: primaryUser.user_id },
        {
          provider,
          user_id: secondaryUserId,
        }
      )
    } else {
      await management.userIdentities.link(
        { id: primaryUser.user_id },
        {
          provider,
          user_id: secondaryUserId,
        }
      )
    }

    // Keep primary user as canonical subject for downstream Actions & session
    api.authentication.setPrimaryUser(primaryUser.user_id)
    console.log(`Linked ${event.user.user_id} to primary user ${primaryUser.user_id}`)
  } catch (err) {
    console.error('Account linking failed:', err)
  }
}
