import { ManagementClient } from 'auth0'
import type { AccessRole } from './rbac.js'

let _mgmt: ManagementClient | undefined

function mgmt(): ManagementClient {
  if (_mgmt) return _mgmt

  const domain = process.env.AUTH0_DOMAIN?.replace(/^https?:\/\//, '').replace(/\/$/, '')
  const clientId = process.env.AUTH0_M2M_CLIENT_ID ?? process.env.AUTH0_M2M_CLIENT_ID
  const clientSecret = process.env.AUTH0_M2M_CLIENT_SECRET ?? process.env.AUTH0_M2M_CLIENT_SECRET

  if (!process.env.AUTH0_M2M_CLIENT_ID || !process.env.AUTH0_M2M_CLIENT_SECRET) {
    console.warn(
      'AUTH0_M2M_CLIENT_ID or AUTH0_M2M_CLIENT_SECRET is not set; falling back to AUTH0_CLIENT_* credentials.'
    )
  }

  if (!domain || !clientId || !clientSecret) {
    const missing = [
      ...(!domain ? ['AUTH0_DOMAIN'] : []),
      ...(!clientId ? ['AUTH0_M2M_CLIENT_ID'] : []),
      ...(!clientSecret ? ['AUTH0_M2M_CLIENT_SECRET'] : []),
    ]
    throw new Error(`Missing Auth0 Management env variable(s): ${missing.join(', ')}.`)
  }

  _mgmt = new ManagementClient({ domain, clientId, clientSecret })
  return _mgmt
}

export interface Auth0Org {
  id: string
  name?: string
  display_name?: string
}

function unwrap<T>(res: T | { data: T }): T {
  return res && typeof res === 'object' && 'data' in (res as { data: T })
    ? (res as { data: T }).data
    : (res as T)
}

export async function createAuth0Org(
  displayName: string,
  slug: string,
  metadata?: Record<string, string>
): Promise<Auth0Org> {
  const res = await mgmt().organizations.create({
    name: slug,
    display_name: displayName,
    ...(metadata ? { metadata } : {}),
  })
  const data = unwrap(res)
  if (!data?.id) {
    throw new Error('Auth0 organization was created but no id was returned.')
  }
  return { id: data.id, name: data.name, display_name: data.display_name }
}

export async function deleteAuth0Org(orgId: string): Promise<void> {
  await mgmt().organizations.delete(orgId)
}

async function resolveDbConnectionId(): Promise<string> {
  const explicitId = process.env.AUTH0_DB_CONNECTION_ID?.trim()
  if (explicitId) return explicitId

  const name = process.env.AUTH0_DB_CONNECTION_NAME?.trim()
  const page = await mgmt().connections.list({
    strategy: ['auth0'],
    ...(name ? { name } : {}),
  })
  const connections = (page.data ?? []).filter((c) => Boolean(c.id))

  if (name) {
    const matches = connections.filter((c) => c.name === name)
    if (matches.length === 1 && matches[0]?.id) return matches[0].id
    if (matches.length > 1) {
      throw new Error(
        `Multiple Auth0 database connections named "${name}" were found; set AUTH0_DB_CONNECTION_ID to disambiguate.`
      )
    }
    throw new Error(`No Auth0 database connection named "${name}" was found.`)
  }

  const dbConnections = connections.filter(
    (c) => c.strategy === 'auth0' || c.strategy === undefined
  )
  if (dbConnections.length === 1 && dbConnections[0]?.id) return dbConnections[0].id
  if (dbConnections.length === 0) {
    throw new Error('No Auth0 database connection was found to enable on the organization.')
  }
  throw new Error(
    'Multiple Auth0 database connections exist; set AUTH0_DB_CONNECTION_ID or AUTH0_DB_CONNECTION_NAME to pick one.'
  )
}

async function resolveOrgConnectionIds(): Promise<string[]> {
  const ids = [await resolveDbConnectionId()]
  return [...new Set(ids.filter((id): id is string => Boolean(id)))]
}

export async function enableOrgConnection(orgId: string): Promise<void> {
  const connectionIds = await resolveOrgConnectionIds()
  const existing = await mgmt().organizations.enabledConnections.list(orgId)

  for (const connectionId of connectionIds) {
    await enableOneOrgConnection(orgId, connectionId, existing.data ?? [])
  }
}

async function enableOneOrgConnection(
  orgId: string,
  connectionId: string,
  existing: {
    connection_id?: string
    assign_membership_on_login?: boolean
    is_signup_enabled?: boolean
  }[]
): Promise<void> {
  const current = existing.find((c) => c.connection_id === connectionId)

  if (current) {
    if (!current.assign_membership_on_login || !current.is_signup_enabled) {
      await mgmt().organizations.enabledConnections.update(orgId, connectionId, {
        assign_membership_on_login: true,
        is_signup_enabled: true,
      })
    }
    return
  }

  await mgmt().organizations.enabledConnections.add(orgId, {
    connection_id: connectionId,
    assign_membership_on_login: true,
    is_signup_enabled: true,
  })
}

export function getAuth0OrgAdminRoleId(): string {
  const roleId = process.env.AUTH0_ORG_ADMIN_ROLE_ID?.trim()
  if (!roleId) {
    throw new Error(
      'AUTH0_ORG_ADMIN_ROLE_ID is required to synchronize delegated organization administration.'
    )
  }
  return roleId
}

export function auth0RolesForAccessRole(role: AccessRole): string[] {
  return role === 'owner' || role === 'admin' ? [getAuth0OrgAdminRoleId()] : []
}

async function memberHasRole(
  orgId: string,
  userId: string,
  targetRoleId: string
): Promise<boolean> {
  const perPage = 100
  for (let page = 0; ; page += 1) {
    const res = await mgmt().organizations.members.roles.list(orgId, userId, {
      page,
      per_page: perPage,
    })
    const items = res.data ?? []
    if (items.some((assigned) => assigned.id === targetRoleId)) return true
    if (items.length < perPage) return false
  }
}

export async function syncAuth0OrgAdminRole(
  orgId: string,
  userId: string,
  role: AccessRole
): Promise<void> {
  const adminRoleId = getAuth0OrgAdminRoleId()
  const hasAdminRole = await memberHasRole(orgId, userId, adminRoleId)
  const needsAdminRole = role === 'owner' || role === 'admin'

  if (needsAdminRole && !hasAdminRole) {
    await mgmt().organizations.members.roles.assign(orgId, userId, { roles: [adminRoleId] })
  }
  if (!needsAdminRole && hasAdminRole) {
    await mgmt().organizations.members.roles.delete(orgId, userId, { roles: [adminRoleId] })
  }
}

export async function addOrgMember(
  orgId: string,
  userId: string,
  roles: string[] = []
): Promise<void> {
  await mgmt().organizations.members.create(orgId, { members: [userId] })
  if (roles.length > 0) {
    await mgmt().organizations.members.roles.assign(orgId, userId, { roles })
  }
}

export async function createOrgInvitationDetails(params: {
  orgId: string
  inviterName: string
  inviteeEmail: string
  clientId: string
  roles?: string[]
  sendEmail?: boolean
}): Promise<{ id?: string; url?: string }> {
  const invitation = await mgmt().organizations.invitations.create(params.orgId, {
    inviter: { name: params.inviterName },
    invitee: { email: params.inviteeEmail },
    client_id: params.clientId,
    ...(params.roles && params.roles.length > 0 ? { roles: params.roles } : {}),
    ...(params.sendEmail === false ? { send_invitation_email: false } : {}),
  })
  const data = unwrap(invitation)
  return { id: data?.id, url: data?.invitation_url }
}

export async function createOrgInvitation(
  params: Omit<Parameters<typeof createOrgInvitationDetails>[0], 'sendEmail'>
): Promise<string | undefined> {
  return (await createOrgInvitationDetails(params)).id
}
