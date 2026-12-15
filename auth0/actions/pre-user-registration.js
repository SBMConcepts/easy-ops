/**
 * Auth0 Action: Pre-User-Registration
 * Trigger: Pre User Registration
 *
 * Blocks interactive self-service signups that arrive without an organization
 * invitation or organization context, and stamps `auth0_org_id` onto
 * `app_metadata` before the user record is persisted.
 *
 * Required Secrets: none
 */

exports.onExecutePreUserRegistration = async (event, api) => {
  const isInteractiveSignup = !!event.transaction
  if (!isInteractiveSignup) {
    return
  }

  const params = (event.transaction && event.transaction.params) || {}
  const query = (event.request && event.request.query) || {}
  const body = (event.request && event.request.body) || {}

  const orgId =
    (event.organization && event.organization.id) ||
    params.organization ||
    query.organization ||
    body.organization ||
    null

  const hasInvitation = !!(params.invitation || query.invitation || body.invitation)
  const hasOrgContext = !!orgId

  if (!hasInvitation && !hasOrgContext) {
    api.access.deny(
      'invitation_required',
      'An organization invitation is required to register for EasyOps.'
    )
    return
  }

  if (orgId) {
    api.user.setAppMetadata('auth0_org_id', orgId)
    api.user.setAppMetadata('org_id', orgId)
  }
}
