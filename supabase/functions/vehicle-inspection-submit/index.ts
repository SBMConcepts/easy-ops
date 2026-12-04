import {
  authenticateSchoolRequest,
  jsonResponse,
  readJsonObject,
  SchoolAuthError,
} from '../_shared/school-ops.ts'

const CHECKLIST_FIELDS = [
  'tires_condition',
  'brakes_functional',
  'emergency_doors_clear',
  'seatbelts_intact',
  'fire_extinguisher_valid',
  'first_aid_kit_stocked',
  'horn_functional',
  'lights_functional',
  'mirrors_intact',
  'no_fluid_leaks',
] as const

const TRIP_TYPES = ['morning_pickup', 'afternoon_dropoff', 'sports_tour', 'maintenance', 'charter']

function isDateCurrentOrFuture(value: string | null): boolean {
  if (!value) return false
  const todaySast = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  return value >= todaySast
}

function signatureDigest(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value)
  return crypto.subtle.digest('SHA-256', bytes).then((digest) =>
    Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  )
}

function isSignatureImage(value: string): boolean {
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match) return false
  try {
    const bytes = atob(match[2])
    if (match[1] === 'png') {
      return (
        bytes.length >= 100 &&
        bytes.charCodeAt(0) === 0x89 &&
        bytes.charCodeAt(1) === 0x50 &&
        bytes.charCodeAt(2) === 0x4e &&
        bytes.charCodeAt(3) === 0x47
      )
    }
    return bytes.length >= 100 && bytes.charCodeAt(0) === 0xff && bytes.charCodeAt(1) === 0xd8
  } catch {
    return false
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return jsonResponse({ ok: true })
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  try {
    const auth = await authenticateSchoolRequest(req)
    const body = await readJsonObject(req)
    if (!body) return jsonResponse({ error: 'A JSON request body is required.' }, 400)

    const vehicleId = typeof body.vehicle_id === 'string' ? body.vehicle_id : ''
    const tripName = typeof body.trip_name === 'string' ? body.trip_name.trim() : ''
    const tripType = typeof body.trip_type === 'string' ? body.trip_type : ''
    const odometer = Number(body.odometer_reading)
    const learners = body.learners_onboard_count === undefined ? 0 : Number(body.learners_onboard_count)
    const signature = typeof body.signature_data_url === 'string' ? body.signature_data_url : ''

    if (!vehicleId || !tripName || tripName.length > 120 || !TRIP_TYPES.includes(tripType)) {
      return jsonResponse({ error: 'A vehicle, trip name, and valid trip type are required.' }, 400)
    }
    if (!Number.isFinite(odometer) || odometer < 0 || !Number.isInteger(learners) || learners < 0) {
      return jsonResponse({ error: 'Odometer and learner count must be valid non-negative numbers.' }, 400)
    }
    if (signature.length > 180_000 || !isSignatureImage(signature)) {
      return jsonResponse({ error: 'A valid signed inspection image is required.' }, 400)
    }
    if (CHECKLIST_FIELDS.some((field) => typeof body[field] !== 'boolean')) {
      return jsonResponse({ error: 'All ten inspection checklist items must be answered.' }, 400)
    }

    const [{ data: driver, error: driverError }, { data: vehicle, error: vehicleError }] =
      await Promise.all([
        auth.supabase
          .from('school_driver_profiles')
          .select(
            'prdp_expiry, status, child_protection_clearance_date, child_protection_clearance_expires_at'
          )
          .eq('auth0_org_id', auth.orgId)
          .eq('auth0_user_id', auth.userId)
          .maybeSingle(),
        auth.supabase
          .from('school_vehicles')
          .select('license_disc_expiry, roadworthy_expiry')
          .eq('auth0_org_id', auth.orgId)
          .eq('id', vehicleId)
          .eq('is_active', true)
          .maybeSingle(),
      ])

    if (driverError || vehicleError) {
      console.error('Inspection eligibility lookup failed:', driverError?.message, vehicleError?.message)
      return jsonResponse({ error: 'Unable to verify driver or vehicle eligibility.' }, 500)
    }
    if (!driver) return jsonResponse({ error: 'An active driver compliance profile is required.' }, 403)
    if (!vehicle) return jsonResponse({ error: 'The selected vehicle is unavailable.' }, 404)

    if (
      driver.status !== 'active' ||
      !isDateCurrentOrFuture(driver.prdp_expiry) ||
      !driver.child_protection_clearance_date ||
      (driver.child_protection_clearance_expires_at !== null &&
        !isDateCurrentOrFuture(driver.child_protection_clearance_expires_at))
    ) {
      return jsonResponse(
        { error: 'A current PrDP and child-protection clearance are required before dispatch.' },
        409
      )
    }
    if (!isDateCurrentOrFuture(vehicle.license_disc_expiry) || !isDateCurrentOrFuture(vehicle.roadworthy_expiry)) {
      return jsonResponse({ error: 'The vehicle licence disc and roadworthy certificate must be current.' }, 409)
    }

    const checklist = Object.fromEntries(
      CHECKLIST_FIELDS.map((field) => [field, body[field]])
    ) as Record<(typeof CHECKLIST_FIELDS)[number], boolean>
    const failedChecks = CHECKLIST_FIELDS.filter((field) => !checklist[field])
    const passed = failedChecks.length === 0
    const digest = await signatureDigest(signature)

    const { data: inspection, error: inspectionError } = await auth.supabase
      .from('vehicle_inspections')
      .insert({
        auth0_org_id: auth.orgId,
        vehicle_id: vehicleId,
        driver_user_id: auth.userId,
        trip_type: tripType,
        trip_name: tripName,
        odometer_reading: odometer,
        ...checklist,
        driver_signature_sha256: digest,
        passed,
        rejection_notes: passed ? null : `Failed checks: ${failedChecks.join(', ')}`,
      })
      .select('id')
      .single()

    if (inspectionError || !inspection) {
      console.error('Inspection record could not be saved:', inspectionError?.message)
      return jsonResponse({ error: 'The inspection could not be recorded.' }, 500)
    }

    const { data: trip, error: tripError } = await auth.supabase
      .from('vehicle_trips')
      .insert({
        auth0_org_id: auth.orgId,
        vehicle_id: vehicleId,
        driver_user_id: auth.userId,
        inspection_id: inspection.id,
        trip_name: tripName,
        learners_onboard_count: learners,
        start_time: passed ? new Date().toISOString() : null,
        status: passed ? 'in_progress' : 'rejected',
      })
      .select('id, status, start_time')
      .single()

    if (tripError || !trip) {
      console.error('Trip record could not be saved:', tripError?.message)
      return jsonResponse(
        { error: 'The inspection was saved, but the trip record could not be created.', inspection_id: inspection.id },
        500
      )
    }

    if (!passed) {
      return jsonResponse(
        {
          error: 'Trip rejected because one or more safety checks failed.',
          failed_checks: failedChecks,
          inspection_id: inspection.id,
          trip,
        },
        409
      )
    }

    return jsonResponse({ inspection_id: inspection.id, trip }, 201)
  } catch (error) {
    if (error instanceof SchoolAuthError) {
      return jsonResponse({ error: error.message }, error.status)
    }
    console.error('Unexpected vehicle inspection submission error:', error)
    return jsonResponse({ error: 'The inspection could not be submitted.' }, 500)
  }
})
