// lib/auth0-config.ts
// Client-side Auth0 metadata for UI/claim helpers (session cookies remain backend-owned).

function readOptionalViteEnv(key: keyof ImportMetaEnv): string {
  const value = import.meta.env[key]
  return typeof value === 'string' ? value.trim() : ''
}

export const AUTH0_DOMAIN = readOptionalViteEnv('VITE_AUTH0_DOMAIN')
export const AUTH0_CLIENT_ID = readOptionalViteEnv('VITE_AUTH0_CLIENT_ID')
export const AUTH0_AUDIENCE = readOptionalViteEnv('VITE_AUTH0_AUDIENCE')

// Must match server/lib/auth.ts (AUTH0_CLAIM_NS), Auth0 Post-Login Action,
// and the Supabase DB org_id() function verbatim.
const RAW_CLAIM_NS = readOptionalViteEnv('VITE_AUTH0_CLAIM_NS') || 'https://app.easyops.co.za/'

export const AUTH0_CLAIM_NS = RAW_CLAIM_NS.endsWith('/') ? RAW_CLAIM_NS : `${RAW_CLAIM_NS}/`

/**
 * Formats custom Auth0 claim keys with a single trailing slash on the namespace.
 */
export function getCustomClaimKey(claimName: string): string {
  const cleanClaim = claimName.replace(/^\/+/, '').trim()
  if (!cleanClaim) {
    throw new Error('Claim name must be a non-empty string.')
  }
  return `${AUTH0_CLAIM_NS}${cleanClaim}`
}
