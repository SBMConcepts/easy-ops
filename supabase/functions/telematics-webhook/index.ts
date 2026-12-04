import { createClient } from '@supabase/supabase-js'
import { jsonResponse } from '../_shared/school-ops.ts'

const PROVIDERS = ['cartrack', 'netstar', 'tracker', 'mix_telematics'] as const
type Provider = (typeof PROVIDERS)[number]

interface Zone {
  zone_type: string
  center_lat: number
  center_lng: number
  radius_meters: number
  polygon_coordinates: unknown
}

function hexToBytes(value: string): Uint8Array | null {
  const hex = value.replace(/^sha256=/i, '')
  if (!/^[\da-f]{64}$/i.test(hex)) return null
  return Uint8Array.from(hex.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16))
}

async function verifySignature(provider: Provider, body: Uint8Array, header: string | null) {
  const envSuffix = provider.toUpperCase()
  const secret = Deno.env.get(`TELEMATICS_${envSuffix}_WEBHOOK_SECRET`)
  const signature = header ? hexToBytes(header) : null
  if (!secret || !signature) return false
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  )
  return crypto.subtle.verify('HMAC', key, signature, body)
}

function isCoordinatePair(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    value[0] >= -90 &&
    value[0] <= 90 &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[1]) &&
    value[1] >= -180 &&
    value[1] <= 180
  )
}

function pointInPolygon(latitude: number, longitude: number, coordinates: unknown): boolean {
  if (!Array.isArray(coordinates) || coordinates.length < 4) return false
  const points = coordinates.filter(isCoordinatePair)
  if (points.length !== coordinates.length) return false

  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [latI, lngI] = points[i]
    const [latJ, lngJ] = points[j]
    const intersects =
      lngI > longitude !== lngJ > longitude &&
      latitude < ((latJ - latI) * (longitude - lngI)) / (lngJ - lngI) + latI
    if (intersects) inside = !inside
  }
  return inside
}

function isInsideZone(latitude: number, longitude: number, zone: Zone): boolean {
  if (zone.polygon_coordinates !== null) {
    if (
      !Array.isArray(zone.polygon_coordinates) ||
      zone.polygon_coordinates.length < 4 ||
      !zone.polygon_coordinates.every(isCoordinatePair)
    ) {
      return false
    }
    return pointInPolygon(latitude, longitude, zone.polygon_coordinates)
  }
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const lat1 = radians(latitude)
  const lat2 = radians(zone.center_lat)
  const deltaLat = lat2 - lat1
  const deltaLng = radians(zone.center_lng - longitude)
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2
  const distanceMeters = 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return distanceMeters <= zone.radius_meters
}

async function readLimitedBody(req: Request): Promise<Uint8Array | null> {
  const maxBytes = 64 * 1024
  const declaredLength = Number(req.headers.get('content-length'))
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) return null
  if (!req.body) return new Uint8Array()
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const body = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return jsonResponse({ ok: true })
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  const rawBody = await readLimitedBody(req)
  if (!rawBody) return jsonResponse({ error: 'Webhook payload exceeds the size limit.' }, 413)

  let event: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(rawBody))
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return jsonResponse({ error: 'Webhook payload must be a JSON object.' }, 400)
    }
    event = parsed as Record<string, unknown>
  } catch {
    return jsonResponse({ error: 'Webhook payload must be valid JSON.' }, 400)
  }

  const provider = typeof event.provider === 'string' ? event.provider : ''
  if (!PROVIDERS.includes(provider as Provider)) {
    return jsonResponse({ error: 'Unsupported telematics provider.' }, 400)
  }
  if (!(await verifySignature(provider as Provider, rawBody, req.headers.get('x-easyops-signature')))) {
    return jsonResponse({ error: 'Webhook signature is invalid.' }, 401)
  }

  const unitId = typeof event.unit_id === 'string' ? event.unit_id.trim() : ''
  const latitude = Number(event.latitude)
  const longitude = Number(event.longitude)
  const speedKmh = Number(event.speed_kmh)
  const eventTime = typeof event.event_at === 'string' ? new Date(event.event_at) : new Date()
  if (
    !unitId ||
    unitId.length > 128 ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    !Number.isFinite(speedKmh) ||
    speedKmh < 0 ||
    speedKmh > 400 ||
    Number.isNaN(eventTime.getTime()) ||
    eventTime.getTime() > Date.now() + 5 * 60_000
  ) {
    return jsonResponse({ error: 'Webhook telemetry fields are invalid.' }, 400)
  }

  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) {
    console.error('Telematics webhook service role is not configured.')
    return jsonResponse({ error: 'Telematics ingestion is not configured.' }, 503)
  }

  const admin = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: vehicles, error: vehicleError } = await admin
    .from('school_vehicles')
    .select(
      'id, auth0_org_id, current_latitude, current_longitude, current_speed_kmh, last_telematics_at'
    )
    .eq('telematics_provider', provider)
    .eq('telematics_unit_id', unitId)
    .eq('is_active', true)
    .limit(2)

  if (vehicleError) {
    console.error('Telematics vehicle lookup failed:', vehicleError.message)
    return jsonResponse({ error: 'The vehicle could not be resolved.' }, 500)
  }
  if (!vehicles?.length) return jsonResponse({ error: 'No active vehicle matches this unit.' }, 404)
  if (vehicles.length > 1) {
    console.error('Telematics unit maps to multiple active school vehicles.')
    return jsonResponse({ error: 'The telematics unit mapping is ambiguous.' }, 409)
  }

  const vehicle = vehicles[0]
  if (vehicle.last_telematics_at && new Date(vehicle.last_telematics_at) > eventTime) {
    return jsonResponse({ accepted: true, ignored: 'stale_event' })
  }

  const { data: zones, error: zoneError } = await admin
    .from('school_campus_zones')
    .select('zone_type, center_lat, center_lng, radius_meters, polygon_coordinates')
    .eq('auth0_org_id', vehicle.auth0_org_id)
    .eq('is_active', true)
  if (zoneError) {
    console.error('Telematics campus zone lookup failed:', zoneError.message)
    return jsonResponse({ error: 'Campus zones could not be loaded.' }, 500)
  }

  const matchingZones = ((zones ?? []) as Zone[]).filter((zone) =>
    isInsideZone(latitude, longitude, zone)
  )
  const gateArrival = matchingZones.some((zone) => zone.zone_type === 'gate')
  const speedViolation = matchingZones.length > 0 && speedKmh > 20
  const update: Record<string, unknown> = {
    current_latitude: latitude,
    current_longitude: longitude,
    current_speed_kmh: speedKmh,
    last_telematics_at: eventTime.toISOString(),
  }
  if (gateArrival) update.last_gate_arrival_at = eventTime.toISOString()
  if (speedViolation) update.last_speed_alert_at = eventTime.toISOString()

  const { error: updateError } = await admin
    .from('school_vehicles')
    .update(update)
    .eq('auth0_org_id', vehicle.auth0_org_id)
    .eq('id', vehicle.id)
  if (updateError) {
    console.error('Telematics vehicle update failed:', updateError.message)
    return jsonResponse({ error: 'Vehicle telemetry could not be saved.' }, 500)
  }

  return jsonResponse({
    accepted: true,
    gate_arrival: gateArrival,
    school_zone_speed_alert: speedViolation,
  })
})
