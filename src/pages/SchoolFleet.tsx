import {
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  Plus,
  ShieldCheck,
} from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '../contexts/AuthContext'
import { useDB } from '../contexts/DatabaseContext'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../components/ui/select'
import '../styles/school-fleet.css'

const CHECKLIST = [
  ['tires_condition', 'Tyres are in safe condition'],
  ['brakes_functional', 'Brakes are functional'],
  ['emergency_doors_clear', 'Emergency doors are clear'],
  ['seatbelts_intact', 'Seatbelts are intact'],
  ['fire_extinguisher_valid', 'Fire extinguisher is valid'],
  ['first_aid_kit_stocked', 'First-aid kit is stocked'],
  ['horn_functional', 'Horn is functional'],
  ['lights_functional', 'Lights are functional'],
  ['mirrors_intact', 'Mirrors are intact'],
  ['no_fluid_leaks', 'No fluid leaks are visible'],
] as const

type ChecklistField = (typeof CHECKLIST)[number][0]
type ChecklistValues = Record<ChecklistField, boolean>

const EMPTY_CHECKLIST = Object.fromEntries(
  CHECKLIST.map(([field]) => [field, false])
) as ChecklistValues

interface Vehicle {
  id: string
  registration_number: string
  fleet_number: string | null
  make_model: string
  passenger_capacity: number
  telematics_provider: string | null
  telematics_unit_id: string | null
  license_disc_expiry: string
  roadworthy_expiry: string
  is_active: boolean
  current_latitude: number | null
  current_longitude: number | null
  current_speed_kmh: number | null
  last_telematics_at: string | null
  last_gate_arrival_at: string | null
  last_speed_alert_at: string | null
}

interface DriverProfile {
  id: string
  auth0_user_id: string
  driver_license_number: string
  license_codes: string[]
  prdp_number: string
  prdp_expiry: string
  child_protection_clearance_date: string | null
  child_protection_clearance_expires_at: string | null
  status: string
}

interface Member {
  auth0_user_id: string
  full_name: string
  employee_code: string | null
  status: string
}

interface Trip {
  id: string
  vehicle_id: string
  driver_user_id: string
  trip_name: string
  start_time: string | null
  end_time: string | null
  learners_onboard_count: number
  status: string
}

interface FleetData {
  vehicles: Vehicle[]
  drivers: DriverProfile[]
  members: Member[]
  trips: Trip[]
  inspections: Array<{ passed: boolean; created_at: string }>
}

const initialVehicleForm = {
  registration_number: '',
  fleet_number: '',
  make_model: '',
  passenger_capacity: '14',
  telematics_provider: '',
  telematics_unit_id: '',
  license_disc_expiry: '',
  roadworthy_expiry: '',
}

const initialDriverForm = {
  auth0_user_id: '',
  driver_license_number: '',
  license_codes: 'C1',
  prdp_number: '',
  prdp_expiry: '',
  child_protection_clearance_date: '',
  child_protection_clearance_expires_at: '',
}

function isWithin30Days(value: string): boolean {
  const daysUntilExpiry = (Date.parse(value) - Date.parse(todayInSast())) / 86_400_000
  return daysUntilExpiry >= 0 && daysUntilExpiry <= 30
}

function isCurrent(value: string | null): boolean {
  if (!value) return false
  return value >= todayInSast()
}

function todayInSast(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function displayDate(value: string | null): string {
  return value ? new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString() : 'Not recorded'
}

function SignaturePad({
  canvasRef,
  onClear,
}: {
  canvasRef: RefObject<HTMLCanvasElement | null>
  onClear: () => void
}) {
  const drawing = useRef(false)

  const position = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * event.currentTarget.width,
      y: ((event.clientY - rect.top) / rect.height) * event.currentTarget.height,
    }
  }

  const startDrawing = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    drawing.current = true
    canvas.setPointerCapture(event.pointerId)
    const point = position(event)
    context.beginPath()
    context.moveTo(point.x, point.y)
  }

  const draw = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const context = canvasRef.current?.getContext('2d')
    if (!context) return
    const point = position(event)
    context.lineTo(point.x, point.y)
    context.stroke()
    context.stroke()
  }

  return (
    <div className="fleet-signature">
      <canvas
        ref={canvasRef}
        width={600}
        height={160}
        aria-label="Draw driver signature"
        onPointerDown={startDrawing}
        onPointerMove={draw}
        onPointerUp={() => {
          drawing.current = false
        }}
        onPointerCancel={() => {
          drawing.current = false
        }}
      />
      <div className="fleet-signature__actions">
        <span>Draw your signature above</span>
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>
          Clear
        </Button>
      </div>
    </div>
  )
}

export default function SchoolFleet() {
  const { organization, user } = useAuth()
  const canManage = Boolean(user?.role && ['owner', 'admin', 'manager'].includes(user.role))
  const supabase = useDB()
  const queryClient = useQueryClient()
  const signatureRef = useRef<HTMLCanvasElement>(null)
  const [activeTab, setActiveTab] = useState('vehicles')
  const [vehicleDialogOpen, setVehicleDialogOpen] = useState(false)
  const [driverDialogOpen, setDriverDialogOpen] = useState(false)
  const [inspectionDialogOpen, setInspectionDialogOpen] = useState(false)
  const [vehicleForm, setVehicleForm] = useState(initialVehicleForm)
  const [driverForm, setDriverForm] = useState(initialDriverForm)
  const [inspectionVehicleId, setInspectionVehicleId] = useState('')
  const [tripName, setTripName] = useState('')
  const [tripType, setTripType] = useState('morning_pickup')
  const [odometer, setOdometer] = useState('')
  const [learners, setLearners] = useState('0')
  const [checklist, setChecklist] = useState<ChecklistValues>({ ...EMPTY_CHECKLIST })

  const { data, isLoading, error } = useQuery<FleetData>({
    queryKey: ['school-fleet', organization?.auth0_org_id],
    queryFn: async () => {
      const [vehicleResult, driverResult, memberResult, tripResult, inspectionResult] =
        await Promise.all([
          supabase
            .from('school_vehicles')
            .select('*')
            .eq('auth0_org_id', organization?.auth0_org_id ?? '')
            .order('registration_number'),
          supabase
            .from('school_driver_profiles')
            .select(
              'id, auth0_user_id, driver_license_number, license_codes, prdp_number, prdp_expiry, child_protection_clearance_date, child_protection_clearance_expires_at, status'
            )
            .eq('auth0_org_id', organization?.auth0_org_id ?? '')
            .order('prdp_expiry'),
          supabase
            .from('org_members')
            .select('auth0_user_id, full_name, employee_code, status')
            .eq('auth0_org_id', organization?.auth0_org_id ?? '')
            .eq('status', 'active')
            .order('full_name'),
          supabase
            .from('vehicle_trips')
            .select(
              'id, vehicle_id, driver_user_id, trip_name, start_time, end_time, learners_onboard_count, status'
            )
            .eq('auth0_org_id', organization?.auth0_org_id ?? '')
            .order('created_at', { ascending: false })
            .limit(50),
          supabase
            .from('vehicle_inspections')
            .select('passed, created_at')
            .eq('auth0_org_id', organization?.auth0_org_id ?? '')
            .gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
            .order('created_at', { ascending: false })
            .limit(500),
        ])

      const queryError =
        vehicleResult.error ||
        driverResult.error ||
        memberResult.error ||
        tripResult.error ||
        inspectionResult.error
      if (queryError) throw queryError

      return {
        vehicles: vehicleResult.data ?? [],
        drivers: driverResult.data ?? [],
        members: memberResult.data ?? [],
        trips: tripResult.data ?? [],
        inspections: inspectionResult.data ?? [],
      }
    },
  })

  const vehicleNames = useMemo(
    () =>
      new Map((data?.vehicles ?? []).map((vehicle) => [vehicle.id, vehicle.registration_number])),
    [data?.vehicles]
  )
  const memberNames = useMemo(
    () => new Map((data?.members ?? []).map((member) => [member.auth0_user_id, member.full_name])),
    [data?.members]
  )
  const activeTrips = (data?.trips ?? []).filter((trip) =>
    ['in_progress', 'delayed', 'incident'].includes(trip.status)
  )
  const activeVehicleCount = new Set(activeTrips.map((trip) => trip.vehicle_id)).size
  const expiringDrivers = (data?.drivers ?? []).filter((driver) =>
    isWithin30Days(driver.prdp_expiry)
  ).length
  const inspections = data?.inspections ?? []
  const passRate = inspections.length
    ? Math.round(
        (inspections.filter((inspection) => inspection.passed).length / inspections.length) * 100
      )
    : null

  const saveVehicle = useMutation({
    mutationFn: async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const { error: saveError } = await supabase.from('school_vehicles').insert({
        auth0_org_id: organization?.auth0_org_id ?? '',
        registration_number: vehicleForm.registration_number.trim(),
        fleet_number: vehicleForm.fleet_number.trim() || null,
        make_model: vehicleForm.make_model.trim(),
        passenger_capacity: Number(vehicleForm.passenger_capacity),
        telematics_provider: vehicleForm.telematics_provider || null,
        telematics_unit_id: vehicleForm.telematics_unit_id.trim() || null,
        license_disc_expiry: vehicleForm.license_disc_expiry,
        roadworthy_expiry: vehicleForm.roadworthy_expiry,
      })
      if (saveError) throw saveError
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['school-fleet'] })
      setVehicleDialogOpen(false)
      setVehicleForm(initialVehicleForm)
      toast.success('Vehicle added to the fleet')
    },
    onError: (saveError: Error) => toast.error(saveError.message || 'Vehicle could not be saved'),
  })

  const saveDriver = useMutation({
    mutationFn: async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const { error: saveError } = await supabase.from('school_driver_profiles').upsert(
        {
          auth0_org_id: organization?.auth0_org_id ?? '',
          auth0_user_id: driverForm.auth0_user_id,
          driver_license_number: driverForm.driver_license_number.trim(),
          license_codes: driverForm.license_codes
            .split(',')
            .map((code) => code.trim().toUpperCase())
            .filter(Boolean),
          prdp_number: driverForm.prdp_number.trim(),
          prdp_expiry: driverForm.prdp_expiry,
          child_protection_clearance_date: driverForm.child_protection_clearance_date || null,
          child_protection_clearance_expires_at:
            driverForm.child_protection_clearance_expires_at || null,
        },
        { onConflict: 'auth0_org_id,auth0_user_id' }
      )
      if (saveError) throw saveError
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['school-fleet'] })
      setDriverDialogOpen(false)
      setDriverForm(initialDriverForm)
      toast.success('Driver compliance profile saved')
    },
    onError: (saveError: Error) =>
      toast.error(saveError.message || 'Driver profile could not be saved'),
  })

  const submitInspection = useMutation({
    mutationFn: async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const signature = signatureRef.current
      if (!signature || signature.toDataURL('image/png') === signatureEmptyDataUrl(signature)) {
        throw new Error('Please draw the driver signature before continuing.')
      }
      const { data: result, error: invokeError } = await supabase.functions.invoke(
        'vehicle-inspection-submit',
        {
          body: {
            vehicle_id: inspectionVehicleId,
            trip_name: tripName.trim(),
            trip_type: tripType,
            odometer_reading: Number(odometer),
            learners_onboard_count: Number(learners),
            signature_data_url: signature.toDataURL('image/png'),
            ...checklist,
          },
        }
      )
      if (invokeError) {
        const context = invokeError.context
        if (context instanceof Response) {
          const responseBody = (await context.json().catch(() => null)) as { error?: string } | null
          throw new Error(responseBody?.error || invokeError.message)
        }
        throw invokeError
      }
      return result
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['school-fleet'] })
      setInspectionDialogOpen(false)
      setChecklist({ ...EMPTY_CHECKLIST })
      setTripName('')
      setOdometer('')
      setLearners('0')
      clearSignature()
      toast.success('Safety inspection passed and trip started')
    },
    onError: (submitError: Error) => {
      queryClient.invalidateQueries({ queryKey: ['school-fleet'] })
      toast.error(submitError.message || 'Inspection could not be submitted')
    },
  })

  const clearSignature = () => {
    const canvas = signatureRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.strokeStyle = '#0f2d5c'
    context.lineWidth = 3
    context.lineCap = 'round'
    context.lineJoin = 'round'
  }

  const openInspection = (vehicleId: string) => {
    setInspectionVehicleId(vehicleId)
    setInspectionDialogOpen(true)
    window.setTimeout(clearSignature, 0)
  }

  if (isLoading) return <div className="fleet-loading">Loading school fleet…</div>
  if (error) {
    return (
      <div className="fleet-state fleet-state--error" role="alert">
        Fleet data could not be loaded: {error.message}
      </div>
    )
  }

  return (
    <main className="fleet-page">
      <header className="fleet-header">
        <div>
          <p className="fleet-eyebrow">TRANSPORT OPERATIONS</p>
          <h1>School Fleet &amp; Transport</h1>
          <p>Manage vehicles, driver compliance, safety inspections, and live trips.</p>
        </div>
        <Button
          onClick={() =>
            openInspection(data?.vehicles.find((vehicle) => vehicle.is_active)?.id ?? '')
          }
          disabled={!data?.vehicles.some((vehicle) => vehicle.is_active)}
        >
          <ClipboardCheck aria-hidden="true" />
          Start pre-trip inspection
        </Button>
      </header>

      <section className="fleet-metrics" aria-label="Fleet overview">
        <MetricCard icon={<Bus />} label="Active buses on route" value={activeVehicleCount} />
        <MetricCard
          icon={<ShieldCheck />}
          label="Drivers on duty"
          value={new Set(activeTrips.map((trip) => trip.driver_user_id)).size}
        />
        <MetricCard
          icon={<AlertTriangle />}
          label="PrDP expiry in 30 days"
          value={expiringDrivers}
          warning={expiringDrivers > 0}
        />
        <MetricCard
          icon={<CheckCircle2 />}
          label="Inspection pass rate · 30 days"
          value={passRate === null ? '—' : `${passRate}%`}
        />
      </section>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="fleet-tabs">
        <TabsList className="fleet-tabs__list">
          <TabsTrigger value="vehicles">
            Vehicle registry ({data?.vehicles.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="drivers">Driver compliance ({data?.drivers.length ?? 0})</TabsTrigger>
          <TabsTrigger value="trips">Live trip board ({activeTrips.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="vehicles">
          <section className="fleet-panel">
            <div className="fleet-panel__header">
              <div>
                <h2>Vehicle registry</h2>
                <p>Registration, roadworthiness, and telematics status.</p>
              </div>
              {canManage && (
                <Button onClick={() => setVehicleDialogOpen(true)}>
                  <Plus aria-hidden="true" /> Add vehicle
                </Button>
              )}
            </div>
            <div className="fleet-table-wrap">
              <table className="fleet-table">
                <thead>
                  <tr>
                    <th>Vehicle</th>
                    <th>Capacity</th>
                    <th>Tracker</th>
                    <th>Licence disc</th>
                    <th>Roadworthy</th>
                    <th>Last location</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {(data?.vehicles ?? []).map((vehicle) => (
                    <tr key={vehicle.id}>
                      <td>
                        <strong>{vehicle.registration_number}</strong>
                        <span>{vehicle.fleet_number || vehicle.make_model}</span>
                      </td>
                      <td>{vehicle.passenger_capacity} seats</td>
                      <td>
                        <span className="fleet-badge">
                          {vehicle.telematics_provider?.replaceAll('_', ' ') ?? 'Manual'}
                        </span>
                        {vehicle.telematics_unit_id && <span>{vehicle.telematics_unit_id}</span>}
                      </td>
                      <td>
                        <ExpiryBadge date={vehicle.license_disc_expiry} />
                      </td>
                      <td>
                        <ExpiryBadge date={vehicle.roadworthy_expiry} />
                      </td>
                      <td>
                        {vehicle.current_latitude !== null && vehicle.current_longitude !== null
                          ? `${vehicle.current_latitude.toFixed(5)}, ${vehicle.current_longitude.toFixed(5)}`
                          : 'No telemetry'}
                        {vehicle.last_gate_arrival_at && (
                          <span>
                            Gate {new Date(vehicle.last_gate_arrival_at).toLocaleTimeString()}
                          </span>
                        )}
                        {vehicle.last_speed_alert_at && (
                          <span className="fleet-alert-text">
                            Speed alert · {vehicle.current_speed_kmh ?? '—'} km/h
                          </span>
                        )}
                      </td>
                      <td>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!vehicle.is_active}
                          onClick={() => openInspection(vehicle.id)}
                        >
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data?.vehicles.length === 0 && (
                <EmptyState text="No fleet vehicles have been added." />
              )}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="drivers">
          <section className="fleet-panel">
            <div className="fleet-panel__header">
              <div>
                <h2>Driver compliance</h2>
                <p>PrDP and child-protection clearance must be current before dispatch.</p>
              </div>
              {canManage && (
                <Button onClick={() => setDriverDialogOpen(true)}>
                  <Plus aria-hidden="true" /> Add driver profile
                </Button>
              )}
            </div>
            <div className="fleet-table-wrap">
              <table className="fleet-table">
                <thead>
                  <tr>
                    <th>Driver</th>
                    <th>Licence codes</th>
                    <th>PrDP</th>
                    <th>Child protection clearance</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.drivers ?? []).map((driver) => (
                    <tr key={driver.id}>
                      <td>
                        <strong>
                          {memberNames.get(driver.auth0_user_id) ?? driver.auth0_user_id}
                        </strong>
                        <span>Licence {driver.driver_license_number}</span>
                      </td>
                      <td>{driver.license_codes.join(', ')}</td>
                      <td>
                        {driver.prdp_number}
                        <span>
                          <ExpiryBadge date={driver.prdp_expiry} />
                        </span>
                      </td>
                      <td>
                        {driver.child_protection_clearance_date ? 'Recorded' : 'Missing'}
                        <span>
                          <ExpiryBadge date={driver.child_protection_clearance_expires_at} />
                        </span>
                      </td>
                      <td>
                        <span
                          className={
                            driver.status === 'active'
                              ? 'fleet-badge fleet-badge--good'
                              : 'fleet-badge fleet-badge--warning'
                          }
                        >
                          {driver.status.replaceAll('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data?.drivers.length === 0 && (
                <EmptyState text="No driver compliance profiles have been added." />
              )}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="trips">
          <section className="fleet-panel">
            <div className="fleet-panel__header">
              <div>
                <h2>Live trip board</h2>
                <p>Active and recently completed school transport trips.</p>
              </div>
            </div>
            <div className="fleet-trip-list">
              {(data?.trips ?? []).map((trip) => (
                <article className="fleet-trip" key={trip.id}>
                  <div className="fleet-trip__icon">
                    <Bus aria-hidden="true" />
                  </div>
                  <div className="fleet-trip__details">
                    <strong>{trip.trip_name}</strong>
                    <span>
                      {vehicleNames.get(trip.vehicle_id) ?? 'Vehicle'} ·{' '}
                      {memberNames.get(trip.driver_user_id) ?? trip.driver_user_id}
                    </span>
                  </div>
                  <span>{trip.learners_onboard_count} learners</span>
                  <span className={`fleet-badge fleet-badge--${trip.status}`}>
                    {trip.status.replaceAll('_', ' ')}
                  </span>
                  <time>
                    {trip.start_time
                      ? new Date(trip.start_time).toLocaleString()
                      : 'Not dispatched'}
                  </time>
                </article>
              ))}
              {data?.trips.length === 0 && <EmptyState text="No trips have been recorded." />}
            </div>
          </section>
        </TabsContent>
      </Tabs>

      <Dialog open={vehicleDialogOpen} onOpenChange={setVehicleDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add fleet vehicle</DialogTitle>
            <DialogDescription>
              Enter the registration, safety expiry dates, and optional tracker ID.
            </DialogDescription>
          </DialogHeader>
          <form className="fleet-form" onSubmit={(event) => saveVehicle.mutate(event)}>
            <div className="fleet-form__grid">
              <FormField label="Registration number" required>
                <Input
                  required
                  value={vehicleForm.registration_number}
                  onChange={(event) =>
                    setVehicleForm({ ...vehicleForm, registration_number: event.target.value })
                  }
                />
              </FormField>
              <FormField label="Fleet number">
                <Input
                  value={vehicleForm.fleet_number}
                  onChange={(event) =>
                    setVehicleForm({ ...vehicleForm, fleet_number: event.target.value })
                  }
                />
              </FormField>
              <FormField label="Make and model" required>
                <Input
                  required
                  value={vehicleForm.make_model}
                  onChange={(event) =>
                    setVehicleForm({ ...vehicleForm, make_model: event.target.value })
                  }
                />
              </FormField>
              <FormField label="Passenger capacity" required>
                <Input
                  required
                  min="1"
                  max="100"
                  type="number"
                  value={vehicleForm.passenger_capacity}
                  onChange={(event) =>
                    setVehicleForm({ ...vehicleForm, passenger_capacity: event.target.value })
                  }
                />
              </FormField>
              <FormField label="Telematics provider">
                <Select
                  value={vehicleForm.telematics_provider || 'manual'}
                  onValueChange={(value) =>
                    setVehicleForm({
                      ...vehicleForm,
                      telematics_provider: value === 'manual' ? '' : (value ?? ''),
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select provider" />
                  </SelectTrigger>
                  <SelectContent>
                    {['manual', 'cartrack', 'netstar', 'tracker', 'mix_telematics', 'other'].map(
                      (provider) => (
                        <SelectItem key={provider} value={provider}>
                          {provider.replaceAll('_', ' ')}
                        </SelectItem>
                      )
                    )}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Tracker unit ID">
                <Input
                  value={vehicleForm.telematics_unit_id}
                  onChange={(event) =>
                    setVehicleForm({ ...vehicleForm, telematics_unit_id: event.target.value })
                  }
                />
              </FormField>
              <FormField label="Licence disc expiry" required>
                <Input
                  required
                  type="date"
                  value={vehicleForm.license_disc_expiry}
                  onChange={(event) =>
                    setVehicleForm({ ...vehicleForm, license_disc_expiry: event.target.value })
                  }
                />
              </FormField>
              <FormField label="Roadworthy expiry" required>
                <Input
                  required
                  type="date"
                  value={vehicleForm.roadworthy_expiry}
                  onChange={(event) =>
                    setVehicleForm({ ...vehicleForm, roadworthy_expiry: event.target.value })
                  }
                />
              </FormField>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setVehicleDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveVehicle.isPending}>
                {saveVehicle.isPending ? 'Saving…' : 'Add vehicle'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={driverDialogOpen} onOpenChange={setDriverDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Driver compliance profile</DialogTitle>
            <DialogDescription>
              Only active workspace members can be assigned as drivers.
            </DialogDescription>
          </DialogHeader>
          <form className="fleet-form" onSubmit={(event) => saveDriver.mutate(event)}>
            <div className="fleet-form__grid">
              <FormField label="Workspace member" required>
                <Select
                  required
                  value={driverForm.auth0_user_id}
                  onValueChange={(value) =>
                    setDriverForm({ ...driverForm, auth0_user_id: value ?? '' })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a driver" />
                  </SelectTrigger>
                  <SelectContent>
                    {(data?.members ?? []).map((member) => (
                      <SelectItem key={member.auth0_user_id} value={member.auth0_user_id}>
                        {member.full_name}
                        {member.employee_code ? ` · ${member.employee_code}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Driver licence number" required>
                <Input
                  required
                  value={driverForm.driver_license_number}
                  onChange={(event) =>
                    setDriverForm({ ...driverForm, driver_license_number: event.target.value })
                  }
                />
              </FormField>
              <FormField label="Licence codes (comma-separated)" required>
                <Input
                  required
                  value={driverForm.license_codes}
                  onChange={(event) =>
                    setDriverForm({ ...driverForm, license_codes: event.target.value })
                  }
                />
              </FormField>
              <FormField label="PrDP number" required>
                <Input
                  required
                  value={driverForm.prdp_number}
                  onChange={(event) =>
                    setDriverForm({ ...driverForm, prdp_number: event.target.value })
                  }
                />
              </FormField>
              <FormField label="PrDP expiry" required>
                <Input
                  required
                  type="date"
                  value={driverForm.prdp_expiry}
                  onChange={(event) =>
                    setDriverForm({ ...driverForm, prdp_expiry: event.target.value })
                  }
                />
              </FormField>
              <FormField label="Clearance issue date">
                <Input
                  type="date"
                  value={driverForm.child_protection_clearance_date}
                  onChange={(event) =>
                    setDriverForm({
                      ...driverForm,
                      child_protection_clearance_date: event.target.value,
                    })
                  }
                />
              </FormField>
              <FormField label="Clearance expiry date">
                <Input
                  type="date"
                  value={driverForm.child_protection_clearance_expires_at}
                  onChange={(event) =>
                    setDriverForm({
                      ...driverForm,
                      child_protection_clearance_expires_at: event.target.value,
                    })
                  }
                />
              </FormField>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDriverDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveDriver.isPending || !driverForm.auth0_user_id}>
                {saveDriver.isPending ? 'Saving…' : 'Save driver'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={inspectionDialogOpen} onOpenChange={setInspectionDialogOpen}>
        <DialogContent className="fleet-inspection-dialog">
          <DialogHeader>
            <DialogTitle>Pre-trip safety inspection</DialogTitle>
            <DialogDescription>
              All ten checks and a driver signature are required. A failed check rejects the trip.
            </DialogDescription>
          </DialogHeader>
          <form className="fleet-form" onSubmit={(event) => submitInspection.mutate(event)}>
            <div className="fleet-form__grid">
              <FormField label="Vehicle" required>
                <Select
                  required
                  value={inspectionVehicleId}
                  onValueChange={(value) => setInspectionVehicleId(value ?? '')}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select vehicle" />
                  </SelectTrigger>
                  <SelectContent>
                    {(data?.vehicles ?? [])
                      .filter((vehicle) => vehicle.is_active)
                      .map((vehicle) => (
                        <SelectItem key={vehicle.id} value={vehicle.id}>
                          {vehicle.registration_number} · {vehicle.make_model}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Trip name" required>
                <Input
                  required
                  value={tripName}
                  onChange={(event) => setTripName(event.target.value)}
                />
              </FormField>
              <FormField label="Trip type" required>
                <Select value={tripType} onValueChange={(value) => setTripType(value ?? '')}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      ['morning_pickup', 'Morning pickup'],
                      ['afternoon_dropoff', 'Afternoon drop-off'],
                      ['sports_tour', 'Sports tour'],
                      ['maintenance', 'Maintenance'],
                      ['charter', 'Charter'],
                    ].map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Odometer reading" required>
                <Input
                  required
                  min="0"
                  step="0.1"
                  type="number"
                  value={odometer}
                  onChange={(event) => setOdometer(event.target.value)}
                />
              </FormField>
              <FormField label="Learners onboard">
                <Input
                  min="0"
                  type="number"
                  value={learners}
                  onChange={(event) => setLearners(event.target.value)}
                />
              </FormField>
            </div>
            <div className="fleet-checklist">
              <h3>Safety checklist</h3>
              {CHECKLIST.map(([field, label]) => (
                <label key={field} className="fleet-checklist__item">
                  <input
                    type="checkbox"
                    checked={checklist[field]}
                    onChange={(event) =>
                      setChecklist({ ...checklist, [field]: event.target.checked })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div>
              <Label>Driver signature</Label>
              <SignaturePad canvasRef={signatureRef} onClear={clearSignature} />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setInspectionDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitInspection.isPending || !inspectionVehicleId}>
                {submitInspection.isPending ? 'Submitting…' : 'Submit inspection & start trip'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  )
}

function signatureEmptyDataUrl(canvas: HTMLCanvasElement): string {
  const empty = document.createElement('canvas')
  empty.width = canvas.width
  empty.height = canvas.height
  return empty.toDataURL('image/png')
}

function MetricCard({
  icon,
  label,
  value,
  warning = false,
}: {
  icon: ReactNode
  label: string
  value: string | number
  warning?: boolean
}) {
  return (
    <article className={`fleet-metric${warning ? ' fleet-metric--warning' : ''}`}>
      <span className="fleet-metric__icon">{icon}</span>
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </article>
  )
}

function FormField({
  label,
  required = false,
  children,
}: {
  label: string
  required?: boolean
  children: ReactNode
}) {
  return (
    <div className="fleet-form__field">
      <Label>
        {label}
        {required && <span aria-hidden="true"> *</span>}
      </Label>
      {children}
    </div>
  )
}

function ExpiryBadge({ date }: { date: string | null }) {
  if (!date) return <span className="fleet-badge fleet-badge--warning">Not recorded</span>
  const expired = !isCurrent(date)
  const expiring = !expired && isWithin30Days(date)
  return (
    <span
      className={`fleet-badge${expired ? ' fleet-badge--danger' : expiring ? ' fleet-badge--warning' : ' fleet-badge--good'}`}
    >
      {expired ? 'Expired' : expiring ? 'Expires soon' : 'Current'} · {displayDate(date)}
    </span>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="fleet-empty">
      <CircleAlert aria-hidden="true" />
      <p>{text}</p>
    </div>
  )
}
