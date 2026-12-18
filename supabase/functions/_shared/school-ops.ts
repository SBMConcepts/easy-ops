import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { jwtVerify } from 'jose'

export interface SchoolAuth {
  supabase: SupabaseClient
  orgId: string
  userId: string
  role: string
}

export class SchoolAuthError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
  }
}

export async function authenticateSchoolRequest(req: Request): Promise<SchoolAuth> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  const secret = Deno.env.get('VITE_SUPABASE_JWT_SECRET')
  const supabaseUrl = Deno.env.get('VITE_SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')

  if (!secret || !supabaseUrl || !anonKey) {
    throw new SchoolAuthError('School operations authentication is not configured.', 503)
  }
  if (!token) throw new SchoolAuthError('Authentication is required.', 401)

  let claims: { sub?: unknown; org_id?: unknown; aud?: unknown }
  try {
    const verified = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ['HS256'],
      audience: 'authenticated',
    })
    claims = verified.payload
  } catch {
    throw new SchoolAuthError('The session token is invalid or expired.', 401)
  }

  if (typeof claims.sub !== 'string' || typeof claims.org_id !== 'string') {
    throw new SchoolAuthError('The session is missing user or organization context.', 401)
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: membership, error } = await supabase
    .from('org_members')
    .select('role')
    .eq('auth0_org_id', claims.org_id)
    .eq('auth0_user_id', claims.sub)
    .maybeSingle()

  if (error) {
    console.error('School operations membership lookup failed:', error.message)
    throw new SchoolAuthError('Unable to verify organization membership.', 500)
  }
  if (!membership) throw new SchoolAuthError('Organization membership is required.', 403)

  return {
    supabase,
    orgId: claims.org_id,
    userId: claims.sub,
    role: membership.role,
  }
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  })
}

export function isOrganizationManager(role: string): boolean {
  return role === 'owner' || role === 'admin' || role === 'manager'
}

export async function readJsonObject(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json()
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
    return body as Record<string, unknown>
  } catch {
    return null
  }
}
