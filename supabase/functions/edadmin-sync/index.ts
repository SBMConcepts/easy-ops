import { createClient } from '@supabase/supabase-js'
import {
  authenticateSchoolRequest,
  isOrganizationManager,
  jsonResponse,
  readJsonObject,
  SchoolAuthError,
} from '../_shared/school-ops.ts'

const PROVIDERS = [
  'ed_admin',
  'd6_plus',
  'adam',
  'tes_engage',
  'edupac',
  'my_encore',
  'custom_sftp',
] as const
const MODES = ['direct_api', 'webhook', 'file_exchange', 'hybrid'] as const
const FREQUENCIES = ['hourly', 'daily', 'twice_daily', 'manual'] as const

type Provider = (typeof PROVIDERS)[number]

interface AttendanceRow {
  date: string
  method: string
  auth0_user_id: string
  org_members: {
    employee_code: string | null
    first_name: string
    last_name: string
    full_name: string
  } | null
  org_sites: { site_name: string } | null
}

interface SafeConfig {
  id: string
  provider: Provider
  connection_mode: string
  api_endpoint: string | null
  institution_code: string | null
  sftp_host: string | null
  sftp_username: string | null
  sync_frequency: string
  last_sync_at: string | null
  sync_status: string
  last_error_message: string | null
  has_credentials: boolean
}

function serviceClient() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('School MIS service is not configured.')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

function validateEndpoint(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string') throw new Error('API endpoint must be a URL.')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('API endpoint must be a valid HTTPS URL.')
  }
  const hostname = url.hostname.toLowerCase()
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname === 'metadata.google.internal' ||
    /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname) ||
    hostname.includes(':')
  ) {
    throw new Error('API endpoint must use HTTPS and a public DNS hostname.')
  }
  return url.toString()
}

function base64UrlSafe(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function decodeBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
}

async function encryptionKey(): Promise<CryptoKey> {
  const secret = Deno.env.get('SCHOOL_MIS_ENCRYPTION_KEY')
  if (!secret || secret.length < 32) {
    throw new Error('SCHOOL_MIS_ENCRYPTION_KEY must be configured with at least 32 characters.')
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

async function encryptCredential(value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await encryptionKey(),
    new TextEncoder().encode(value)
  )
  return `v1.${base64UrlSafe(iv)}.${base64UrlSafe(new Uint8Array(encrypted))}`
}

async function decryptCredential(value: string): Promise<string> {
  const [version, iv, encrypted, ...extra] = value.split('.')
  if (version !== 'v1' || !iv || !encrypted || extra.length) {
    throw new Error('Stored MIS credentials use an unsupported encryption format.')
  }
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decodeBase64(iv) },
    await encryptionKey(),
    decodeBase64(encrypted)
  )
  return new TextDecoder().decode(decrypted)
}

function safeConfig(row: Record<string, unknown>, hasCredentials: boolean): SafeConfig {
  return {
    id: String(row.id),
    provider: row.provider as Provider,
    connection_mode: String(row.connection_mode),
    api_endpoint: typeof row.api_endpoint === 'string' ? row.api_endpoint : null,
    institution_code: typeof row.institution_code === 'string' ? row.institution_code : null,
    sftp_host: typeof row.sftp_host === 'string' ? row.sftp_host : null,
    sftp_username: typeof row.sftp_username === 'string' ? row.sftp_username : null,
    sync_frequency: String(row.sync_frequency),
    last_sync_at: typeof row.last_sync_at === 'string' ? row.last_sync_at : null,
    sync_status: String(row.sync_status),
    last_error_message: typeof row.last_error_message === 'string' ? row.last_error_message : null,
    has_credentials: hasCredentials,
  }
}

function sastDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function escapeCsv(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replaceAll('"', '""')}"`
}

function verificationMethod(value: string): string {
  switch (value) {
    case 'qr':
      return 'QR'
    case 'biometric':
      return 'BIOMETRIC_DEVICE'
    case 'whatsapp':
      return 'WHATSAPP'
    case 'ussd':
      return 'USSD'
    default:
      return 'UNKNOWN'
  }
}

async function writeSyncLog(
  orgId: string,
  provider: Provider,
  status: 'success' | 'failed',
  records: number,
  durationMs: number,
  errorMessage: string | null = null
): Promise<void> {
  const { error } = await serviceClient().from('school_sync_logs').insert({
    auth0_org_id: orgId,
    provider,
    direction: 'outbound',
    records_synced: records,
    status,
    duration_ms: durationMs,
    error_message: errorMessage,
  })
  if (error) console.error('School MIS sync log could not be written:', error.message)
}

async function csvExport(
  orgId: string,
  provider: Provider,
  date: string
): Promise<{ csv: string; count: number }> {
  const supabase = serviceClient()
  const { data, error } = await supabase
    .from('org_attendance')
    .select(
      'date, method, auth0_user_id, org_members!org_attendance_member_fkey(employee_code, first_name, last_name, full_name), org_sites!org_attendance_site_fkey(site_name)'
    )
    .eq('auth0_org_id', orgId)
    .eq('date', date)
    .order('auth0_user_id')

  if (error) throw new Error('Attendance could not be loaded for export.')

  const rows = (data ?? []) as AttendanceRow[]
  const header = [
    'StaffCode',
    'FullName',
    'Date',
    'CheckInTime',
    'CheckOutTime',
    'SiteZone',
    'VerificationMethod',
  ]
  const csv = [
    header.map(escapeCsv).join(','),
    ...rows.map((row) =>
      [
        row.org_members?.employee_code || row.auth0_user_id,
        row.org_members?.full_name ||
          [row.org_members?.first_name, row.org_members?.last_name].filter(Boolean).join(' '),
        row.date,
        '',
        '',
        row.org_sites?.site_name ?? '',
        verificationMethod(row.method),
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ].join('\r\n')

  return { csv, count: rows.length }
}

Deno.serve(async (req: Request) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  let orgId: string | undefined
  let provider: Provider = 'ed_admin'
  let shouldLogSyncFailure = false
  const startedAt = Date.now()

  try {
    const auth = await authenticateSchoolRequest(req)
    orgId = auth.orgId
    if (!isOrganizationManager(auth.role)) {
      return jsonResponse({ error: 'A workspace manager role is required.' }, 403)
    }

    const body = await readJsonObject(req)
    if (!body) return jsonResponse({ error: 'A JSON request body is required.' }, 400)
    const action = typeof body.action === 'string' ? body.action : ''
    const requestedProvider = typeof body.provider === 'string' ? body.provider : 'ed_admin'
    if (!PROVIDERS.includes(requestedProvider as Provider)) {
      return jsonResponse({ error: 'Unsupported MIS provider.' }, 400)
    }
    provider = requestedProvider as Provider

    const admin = serviceClient()
    if (action === 'get_config') {
      const { data, error } = await admin
        .from('school_mis_integrations')
        .select(
          'id, provider, connection_mode, api_endpoint, institution_code, sftp_host, sftp_username, sync_frequency, last_sync_at, sync_status, last_error_message'
        )
        .eq('auth0_org_id', orgId)
        .order('provider')
      if (error) throw new Error('Integration settings could not be loaded.')
      const { data: secrets, error: secretError } = await admin
        .from('school_mis_integration_secrets')
        .select('integration_id')
        .eq('auth0_org_id', orgId)
      if (secretError) throw new Error('Integration credential status could not be loaded.')
      const configuredSecrets = new Set((secrets ?? []).map((secret) => secret.integration_id))
      return jsonResponse({
        integrations: (data ?? []).map((row) => safeConfig(row, configuredSecrets.has(row.id))),
      })
    }

    if (action === 'save_config') {
      const mode = typeof body.connection_mode === 'string' ? body.connection_mode : 'file_exchange'
      const frequency = typeof body.sync_frequency === 'string' ? body.sync_frequency : 'daily'
      if (!MODES.includes(mode as (typeof MODES)[number])) {
        return jsonResponse({ error: 'Unsupported connection mode.' }, 400)
      }
      if (!FREQUENCIES.includes(frequency as (typeof FREQUENCIES)[number])) {
        return jsonResponse({ error: 'Unsupported sync frequency.' }, 400)
      }
      const endpoint = validateEndpoint(body.api_endpoint)
      const institutionCode =
        typeof body.institution_code === 'string' ? body.institution_code.trim() || null : null
      const sftpHost = typeof body.sftp_host === 'string' ? body.sftp_host.trim() || null : null
      const sftpUsername =
        typeof body.sftp_username === 'string' ? body.sftp_username.trim() || null : null
      const credential = typeof body.credential === 'string' ? body.credential : ''
      const hasNewCredential = credential.trim().length > 0
      if (credential.length > 4096) return jsonResponse({ error: 'Credential is too long.' }, 400)

      const { data: current, error: currentError } = await admin
        .from('school_mis_integrations')
        .select('id')
        .eq('auth0_org_id', orgId)
        .eq('provider', provider)
        .maybeSingle()
      if (currentError) throw new Error('Existing integration settings could not be loaded.')

      let hasCredentials = false
      if (current) {
        const { data: existingSecret, error: existingSecretError } = await admin
          .from('school_mis_integration_secrets')
          .select('integration_id')
          .eq('auth0_org_id', orgId)
          .eq('integration_id', current.id)
          .maybeSingle()
        if (existingSecretError)
          throw new Error('Existing integration credentials could not be loaded.')
        hasCredentials = !!existingSecret
      }
      const { data, error } = await admin
        .from('school_mis_integrations')
        .upsert(
          {
            auth0_org_id: orgId,
            provider,
            connection_mode: mode,
            sync_frequency: frequency,
            api_endpoint: endpoint,
            institution_code: institutionCode,
            sftp_host: sftpHost,
            sftp_username: sftpUsername,
            sync_status: 'idle',
            last_error_message: null,
          },
          { onConflict: 'auth0_org_id,provider' }
        )
        .select(
          'id, provider, connection_mode, api_endpoint, institution_code, sftp_host, sftp_username, sync_frequency, last_sync_at, sync_status, last_error_message'
        )
        .single()
      if (error || !data) throw new Error('Integration settings could not be saved.')
      if (hasNewCredential) {
        const encrypted = await encryptCredential(credential)
        const { error: secretError } = await admin.from('school_mis_integration_secrets').upsert(
          {
            integration_id: data.id,
            auth0_org_id: orgId,
            credentials_encrypted: encrypted,
          },
          { onConflict: 'integration_id' }
        )
        if (secretError)
          throw new Error('Integration settings were saved, but credentials could not be stored.')
        hasCredentials = true
      }
      return jsonResponse({ integration: safeConfig(data, hasCredentials) }, 200)
    }

    if (action === 'export_attendance' || action === 'manual_sync') {
      shouldLogSyncFailure = true
      if (provider !== 'ed_admin') {
        return jsonResponse(
          {
            error: 'Attendance CSV export and delivery are currently supported for Ed-admin only.',
          },
          501
        )
      }
      const requestedDate = typeof body.date === 'string' ? body.date : sastDate()
      if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
        return jsonResponse({ error: 'Date must use YYYY-MM-DD format.' }, 400)
      }
      const parsedDate = new Date(`${requestedDate}T00:00:00.000Z`)
      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== requestedDate
      ) {
        return jsonResponse({ error: 'The requested date is invalid.' }, 400)
      }
      const { data: config, error: configError } = await admin
        .from('school_mis_integrations')
        .select('id, connection_mode, api_endpoint, institution_code')
        .eq('auth0_org_id', orgId)
        .eq('provider', provider)
        .maybeSingle()
      if (configError) throw new Error('Integration settings could not be loaded.')
      if (!config) return jsonResponse({ error: 'Configure this provider before exporting.' }, 409)

      const exported = await csvExport(orgId, provider, requestedDate)
      if (action === 'manual_sync') {
        if (config.connection_mode !== 'direct_api' || !config.api_endpoint) {
          return jsonResponse(
            {
              error:
                'Automated SFTP/file exchange is not configured. Download the CSV export instead.',
            },
            501
          )
        }
        const { data: secret, error: secretError } = await admin
          .from('school_mis_integration_secrets')
          .select('credentials_encrypted')
          .eq('auth0_org_id', orgId)
          .eq('integration_id', config.id)
          .maybeSingle()
        if (secretError) throw new Error('Integration credentials could not be loaded.')
        if (!secret) {
          return jsonResponse({ error: 'Save an API credential before running a sync.' }, 409)
        }
        const credential = await decryptCredential(secret.credentials_encrypted)
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), 10_000)
        let response: Response
        try {
          response = await fetch(config.api_endpoint, {
            method: 'POST',
            redirect: 'error',
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${credential}`,
              'Content-Type': 'text/csv; charset=utf-8',
              ...(config.institution_code ? { 'X-Institution-Code': config.institution_code } : {}),
            },
            body: exported.csv,
          })
        } finally {
          clearTimeout(timeout)
        }
        if (!response.ok) {
          const failureMessage = `Remote endpoint returned HTTP ${response.status}.`
          await writeSyncLog(orgId, provider, 'failed', 0, Date.now() - startedAt, failureMessage)
          const { error: updateError } = await admin
            .from('school_mis_integrations')
            .update({
              sync_status: 'failed',
              last_error_message: failureMessage,
            })
            .eq('auth0_org_id', orgId)
            .eq('provider', provider)
          if (updateError) {
            console.error('MIS failed status could not be saved:', updateError.message)
          }
          return jsonResponse(
            { error: `The configured MIS endpoint returned HTTP ${response.status}.` },
            502
          )
        }
        await writeSyncLog(orgId, provider, 'success', exported.count, Date.now() - startedAt)
        const { error: updateError } = await admin
          .from('school_mis_integrations')
          .update({
            last_sync_at: new Date().toISOString(),
            sync_status: 'success',
            last_error_message: null,
          })
          .eq('auth0_org_id', orgId)
          .eq('provider', provider)
        if (updateError) {
          console.error('MIS sync success status could not be saved:', updateError.message)
          return jsonResponse(
            { error: 'Attendance was sent, but the integration status could not be updated.' },
            500
          )
        }
        return jsonResponse({ records_synced: exported.count, date: requestedDate })
      }

      await writeSyncLog(orgId, provider, 'success', exported.count, Date.now() - startedAt)
      return new Response(exported.csv, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="easyops_attendance_${requestedDate.replaceAll('-', '')}.csv"`,
          'Cache-Control': 'no-store',
          'X-Export-Warning':
            'Clock-in and clock-out times are blank because the attendance source stores daily aggregates only.',
        },
      })
    }

    if (action === 'test_connection') {
      const { data: config, error } = await admin
        .from('school_mis_integrations')
        .select('id, connection_mode, api_endpoint, institution_code')
        .eq('auth0_org_id', orgId)
        .eq('provider', provider)
        .maybeSingle()
      if (error) throw new Error('Integration settings could not be loaded.')
      if (!config?.api_endpoint || config.connection_mode !== 'direct_api') {
        return jsonResponse(
          { error: 'Connection testing is available after configuring a direct API endpoint.' },
          409
        )
      }
      const { data: secret, error: secretError } = await admin
        .from('school_mis_integration_secrets')
        .select('credentials_encrypted')
        .eq('auth0_org_id', orgId)
        .eq('integration_id', config.id)
        .maybeSingle()
      if (secretError) throw new Error('Integration credentials could not be loaded.')
      if (!secret) {
        return jsonResponse({ error: 'Save an API credential before testing the connection.' }, 409)
      }
      const credential = await decryptCredential(secret.credentials_encrypted)
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 8_000)
      let response: Response
      try {
        response = await fetch(config.api_endpoint, {
          method: 'GET',
          redirect: 'error',
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${credential}`,
            ...(config.institution_code ? { 'X-Institution-Code': config.institution_code } : {}),
          },
        })
      } finally {
        clearTimeout(timeout)
      }
      if (!response.ok) {
        return jsonResponse({ error: `The MIS endpoint returned HTTP ${response.status}.` }, 502)
      }
      return jsonResponse({ connected: true })
    }

    return jsonResponse({ error: 'Unsupported integration action.' }, 400)
  } catch (error) {
    if (error instanceof SchoolAuthError)
      return jsonResponse({ error: error.message }, error.status)
    if (error instanceof Error) {
      console.error('School MIS operation failed:', error.message)
      if (error.message.includes('API endpoint')) {
        return jsonResponse({ error: error.message }, 400)
      }
      if (error.message.includes('credentials could not be stored')) {
        return jsonResponse({ error: error.message }, 500)
      }
      if (error.message.includes('SCHOOL_MIS_ENCRYPTION_KEY')) {
        return jsonResponse({ error: error.message }, 503)
      }
    } else {
      console.error('Unexpected school MIS operation failure:', error)
    }
    if (orgId && shouldLogSyncFailure) {
      try {
        await writeSyncLog(
          orgId,
          provider,
          'failed',
          0,
          Date.now() - startedAt,
          'The integration operation failed.'
        )
      } catch (logError) {
        console.error('MIS failure audit could not be written:', logError)
      }
    }
    return jsonResponse({ error: 'The integration operation failed.' }, 500)
  }
})
