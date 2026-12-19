/**
 * Auth0 Pre-User Registration Action: Invitation & Organization Gate
 * @param {Event} event - Registration request metadata.
 * @param {PreUserRegistrationAPI} api - Interface to deny registration.
 */
exports.onExecutePreUserRegistration = async (event, api) => {
  const requireInvite = event.secrets.REQUIRE_INVITATION === 'true'
  if (!requireInvite) {
    return
  }

  const connectionName = event.connection?.name
  const allowGoogleBypass = event.secrets.ALLOW_GOOGLE_INVITE_BYPASS === 'true'

  if (allowGoogleBypass && connectionName === 'google-oauth2') {
    return
  }

  const body = event.request?.body || {}
  const clientMetadata =
    body.client_metadata && typeof body.client_metadata === 'object' ? body.client_metadata : {}

  const rawInvitation = clientMetadata.invitation ?? event.request?.query?.invitation ?? ''
  const invitationToken = typeof rawInvitation === 'string' ? rawInvitation.trim() : ''

  // Require a non-trivial invitation token (do not trust raw organization IDs alone)
  if (invitationToken.length >= 16) {
    return
  }

  api.access.deny('invitation_required', 'Registration requires a valid workspace invitation link.')
}
