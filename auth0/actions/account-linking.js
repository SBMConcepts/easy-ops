const { ManagementClient } = require('auth0')

/**
 * Auth0 Post-Login Action: Safe Automatic Account Linking for Google OAuth2
 * Place BEFORE post-login.js in the Login flow so sync & claims use the primary user.
 */
exports.onExecutePostLogin = async (event, api) => {
  const email = event.user.email
  const connectionName = event.connection?.name

  if (!email || connectionName !== 'google-oauth2') {
    return
  }

  const currentIdentity = event.user.identities?.find(
    (id) => `${id.provider}|${id.user_id}` === event.user.user_id
  )

  if (!event.user.email_verified || !currentIdentity || currentIdentity.isSocial === false) {
    return
  }

  const domain = event.secrets.AUTH0_DOMAIN
  const clientId = event.secrets.AUTH0_CLIENT_ID
  const clientSecret = event.secrets.AUTH0_CLIENT_SECRET

  if (!domain || !clientId || !clientSecret) {
    console.error('Missing Auth0 Management API Action secrets.')
    return
  }

  const provider = currentIdentity.provider
  const secondaryUserId = String(currentIdentity.user_id)
  if (!provider || !secondaryUserId || provider === 'auth0') {
    return
  }

  const management = new ManagementClient({
    domain,
    clientId,
    clientSecret,
  })

  try {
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

    if (primaryUsers.length > 1) {
      console.warn(`Multiple primary auth0 accounts found for ${email}; skipping auto-link.`)
      return
    }

    const primaryUser = primaryUsers[0]
    const alreadyLinked = primaryUser.identities?.some(
      (id) => id.provider === provider && String(id.user_id) === secondaryUserId
    )

    if (!alreadyLinked) {
      const linkPayload = {
        provider,
        user_id: secondaryUserId,
      }

      if (typeof management.users?.link === 'function') {
        await management.users.link({ id: primaryUser.user_id }, linkPayload)
      } else if (typeof management.userIdentities?.link === 'function') {
        await management.userIdentities.link({ id: primaryUser.user_id }, linkPayload)
      } else {
        throw new Error('ManagementClient link method not available in runtime.')
      }
    }

    if (typeof api.authentication?.setPrimaryUser === 'function') {
      api.authentication.setPrimaryUser(primaryUser.user_id)
    }

    console.log(`Linked ${event.user.user_id} to primary user ${primaryUser.user_id}`)
  } catch (err) {
    console.error('Account linking failed:', err)
  }
}
