import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose'

export const AUTH0_CLAIM_NS = 'https://easyops.us.auth0.com/'

export interface Auth0Claims extends JWTPayload {
  sub: string
  email?: string
  org_id?: string
  auth0_org_id?: string
  role?: string
}

function getIssuer(): string {
  const domain = process.env.AUTH0_DOMAIN
  if (!domain) throw new Error('Missing AUTH0_DOMAIN environment variable.')
  const host = domain.replace(/^https?:\/\//, '').replace(/\/$/, '')
  return `https://${host}/`
}

let _jwks: ReturnType<typeof createRemoteJWKSet> | undefined
function getJwks() {
  if (!_jwks) {
    _jwks = createRemoteJWKSet(new URL(`${getIssuer()}.well-known/jwks.json`))
  }
  return _jwks
}

export async function verifyAuth0Token(token: string): Promise<Auth0Claims> {
  const audience = process.env.AUTH0_AUDIENCE
  if (!audience) throw new Error('Missing AUTH0_AUDIENCE environment variable.')

  const { payload } = await jwtVerify(token, getJwks(), {
    issuer: getIssuer(),
    audience,
  })

  const orgId =
    (payload[`${AUTH0_CLAIM_NS}auth0_org_id`] as string | undefined) ??
    (payload[`${AUTH0_CLAIM_NS}org_id`] as string | undefined) ??
    (payload['auth0_org_id'] as string | undefined) ??
    (payload['org_id'] as string | undefined)

  const role =
    (payload[`${AUTH0_CLAIM_NS}role`] as string | undefined) ??
    (payload['role'] as string | undefined)

  return {
    ...payload,
    sub: payload.sub as string,
    email: payload['email'] as string | undefined,
    org_id: orgId,
    auth0_org_id: orgId,
    role,
  }
}

export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  return match ? match[1] : null
}
