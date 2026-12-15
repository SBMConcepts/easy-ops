import { jwtVerify, createRemoteJWKSet } from 'jose'

let _jwks: ReturnType<typeof createRemoteJWKSet> | undefined

function getJwks() {
  if (_jwks) return _jwks
  const jwksUrl = Deno.env.get('AUTH0_JWKS_URL')
  if (!jwksUrl) {
    throw new Error('Missing AUTH0_JWKS_URL environment variable.')
  }
  _jwks = createRemoteJWKSet(new URL(jwksUrl))
  return _jwks
}

export async function verifyAuth0(req: Request) {
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.startsWith('Bearer ')) {
    throw new Error('Missing Bearer token.')
  }
  const token = auth.slice('Bearer '.length).trim()
  if (!token) {
    throw new Error('Empty Bearer token.')
  }

  const issuer = Deno.env.get('AUTH0_ISSUER')
  const audience = Deno.env.get('AUTH0_AUDIENCE')
  if (!issuer || !audience) {
    throw new Error('Missing AUTH0_ISSUER or AUTH0_AUDIENCE environment variable.')
  }

  const { payload } = await jwtVerify(token, getJwks(), {
    issuer,
    audience,
  })
  return payload as {
    auth0_org_id: string
    auth0_user_id: string
    sub: string
    org_id: string
    roles?: string[]
    email?: string
  }
}
