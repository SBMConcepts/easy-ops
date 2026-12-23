import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '../../contexts/AuthContext'
import { useDatabase } from '../../contexts/DatabaseContext'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import '../../styles/campus-zones.css'

interface SiteOption {
  id: string
  name: string
}

interface RoleOption {
  id: string
  name: string
}

interface CampusZone {
  id: string
  site_id: string | null
  zone_name: string
  zone_type: string
  center_lat: number
  center_lng: number
  radius_meters: number
  polygon_coordinates: unknown
  is_active: boolean
}

interface ZoneAssignment {
  zone_id: string
  job_role_id: string
}

interface ZoneForm {
  site_id: string
  zone_name: string
  zone_type: string
  center_lat: string
  center_lng: string
  radius_meters: number
  polygon_coordinates: string
  role_ids: string[]
}

const EMPTY_FORM: ZoneForm = {
  site_id: '',
  zone_name: '',
  zone_type: 'perimeter',
  center_lat: '',
  center_lng: '',
  radius_meters: 150,
  polygon_coordinates: '',
  role_ids: [],
}

function isPolygonCoordinates(value: unknown): value is number[][] {
  return (
    Array.isArray(value) &&
    value.length >= 4 &&
    value.every(
      (point) =>
        Array.isArray(point) &&
        point.length >= 2 &&
        typeof point[0] === 'number' &&
        Number.isFinite(point[0]) &&
        point[0] >= -90 &&
        point[0] <= 90 &&
        typeof point[1] === 'number' &&
        Number.isFinite(point[1]) &&
        point[1] >= -180 &&
        point[1] <= 180
    )
  )
}

export default function CampusZones({
  sites,
  roles,
}: {
  sites: SiteOption[]
  roles: RoleOption[]
}) {
  const { organization, user } = useAuth()
  const { supabase } = useDatabase()
  const queryClient = useQueryClient()
  const canWrite = Boolean(user?.role && ['owner', 'admin', 'manager'].includes(user.role))
  const [form, setForm] = useState<ZoneForm>(EMPTY_FORM)
  const [editingId, setEditingId] = useState<string | null>(null)

  const orgId = organization?.auth0_org_id ?? null

  const {
    data: zoneData = { zones: [], assignments: [] },
    isLoading,
    error,
  } = useQuery({
    queryKey: ['school-campus-zones', orgId],
    enabled: Boolean(orgId && supabase),
    queryFn: async () => {
      if (!orgId || !supabase) {
        return { zones: [], assignments: [] }
      }
      const [zoneResult, assignmentResult] = await Promise.all([
        supabase
          .from('school_campus_zones')
          .select('*')
          .eq('auth0_org_id', orgId)
          .order('zone_name'),
        supabase
          .from('school_campus_zone_role_access')
          .select('zone_id, job_role_id')
          .eq('auth0_org_id', orgId),
      ])
      if (zoneResult.error) throw zoneResult.error
      if (assignmentResult.error) throw assignmentResult.error
      return {
        zones: zoneResult.data ?? [],
        assignments: assignmentResult.data ?? [],
      }
    },
  })

  const siteNames = useMemo(() => new Map(sites.map((site) => [site.id, site.name])), [sites])
  const roleNames = useMemo(() => new Map(roles.map((role) => [role.id, role.name])), [roles])
  const rolesByZone = useMemo(() => {
    const assigned = new Map<string, string[]>()
    for (const assignment of (zoneData.assignments ?? []) as ZoneAssignment[]) {
      const current = assigned.get(assignment.zone_id) ?? []
      current.push(assignment.job_role_id)
      assigned.set(assignment.zone_id, current)
    }
    return assigned
  }, [zoneData.assignments])

  const saveZone = useMutation({
    mutationFn: async () => {
      if (!orgId || !supabase) {
        throw new Error('Organization context or database client is missing.')
      }
      const latitude = Number(form.center_lat)
      const longitude = Number(form.center_lng)
      if (!form.zone_name.trim()) throw new Error('Zone name is required.')
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
        throw new Error('Latitude must be between -90 and 90.')
      }
      if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new Error('Longitude must be between -180 and 180.')
      }
      let polygon: number[][] | null = null
      if (form.polygon_coordinates.trim()) {
        let parsed: unknown
        try {
          parsed = JSON.parse(form.polygon_coordinates)
        } catch {
          throw new Error('Polygon coordinates must be valid JSON.')
        }
        if (!isPolygonCoordinates(parsed)) {
          throw new Error('Polygon must contain at least four [latitude, longitude] pairs.')
        }
        polygon = parsed
      }

      const zoneValues = {
        auth0_org_id: orgId,
        site_id: form.site_id,
        zone_name: form.zone_name.trim(),
        zone_type: form.zone_type,
        center_lat: latitude,
        center_lng: longitude,
        radius_meters: form.radius_meters,
        polygon_coordinates: polygon,
      }
      const zoneResult = editingId
        ? await supabase
            .from('school_campus_zones')
            .update(zoneValues)
            .eq('auth0_org_id', orgId)
            .eq('id', editingId)
            .select('id')
            .single()
        : await supabase.from('school_campus_zones').insert(zoneValues).select('id').single()
      if (zoneResult.error) throw zoneResult.error

      const { error: deleteError } = await supabase
        .from('school_campus_zone_role_access')
        .delete()
        .eq('auth0_org_id', orgId)
        .eq('zone_id', zoneResult.data.id)
      if (deleteError) throw deleteError

      if (form.role_ids.length) {
        const { error: assignmentError } = await supabase
          .from('school_campus_zone_role_access')
          .insert(
            form.role_ids.map((jobRoleId) => ({
              auth0_org_id: orgId,
              zone_id: zoneResult.data.id,
              job_role_id: jobRoleId,
            }))
          )
        if (assignmentError) throw assignmentError
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['school-campus-zones'] })
      setEditingId(null)
      setForm(EMPTY_FORM)
      toast.success('Campus zone saved')
    },
    onError: (saveError: Error) =>
      toast.error(saveError.message || 'Campus zone could not be saved'),
  })

  const deleteZone = useMutation({
    mutationFn: async (zoneId: string) => {
      if (!orgId || !supabase) {
        throw new Error('Organization context or database client is missing.')
      }
      const { error: deleteError } = await supabase
        .from('school_campus_zones')
        .delete()
        .eq('auth0_org_id', orgId)
        .eq('id', zoneId)
      if (deleteError) throw deleteError
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['school-campus-zones'] })
      toast.success('Campus zone deleted')
    },
    onError: (deleteError: Error) =>
      toast.error(deleteError.message || 'Campus zone could not be deleted'),
  })

  const editZone = (zone: CampusZone) => {
    setEditingId(zone.id)
    setForm({
      site_id: zone.site_id ?? '',
      zone_name: zone.zone_name,
      zone_type: zone.zone_type,
      center_lat: String(zone.center_lat),
      center_lng: String(zone.center_lng),
      radius_meters: zone.radius_meters,
      polygon_coordinates: Array.isArray(zone.polygon_coordinates)
        ? JSON.stringify(zone.polygon_coordinates)
        : '',
      role_ids: rolesByZone.get(zone.id) ?? [],
    })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setForm(EMPTY_FORM)
  }

  const toggleRole = (roleId: string) => {
    setForm((current) => ({
      ...current,
      role_ids: current.role_ids.includes(roleId)
        ? current.role_ids.filter((id) => id !== roleId)
        : [...current.role_ids, roleId],
    }))
  }

  return (
    <div className="campus-zones">
      <section className="campus-zones__panel">
        <header className="campus-zones__header">
          <div>
            <h2>Campus geofences</h2>
            <p>Set site-based check-in areas and assign permitted job roles.</p>
          </div>
        </header>

        {canWrite && (
          <form
            className="campus-zones__form"
            onSubmit={(event) => {
              event.preventDefault()
              saveZone.mutate()
            }}
          >
            <div className="campus-zones__form-grid">
              <div className="campus-zones__field">
                <Label htmlFor="campus-zone-name">Zone name</Label>
                <Input
                  id="campus-zone-name"
                  required
                  value={form.zone_name}
                  onChange={(event) => setForm({ ...form, zone_name: event.target.value })}
                  placeholder="Main entrance gate"
                />
              </div>
              <div className="campus-zones__field">
                <Label>Linked site</Label>
                <Select
                  value={form.site_id || 'all-sites'}
                  onValueChange={(value) =>
                    setForm({ ...form, site_id: value === 'all-sites' ? '' : (value ?? '') })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a site" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all-sites">Entire organization</SelectItem>
                    {sites.map((site) => (
                      <SelectItem key={site.id} value={site.id}>
                        {site.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="campus-zones__field">
                <Label>Zone type</Label>
                <Select
                  value={form.zone_type}
                  onValueChange={(value) => setForm({ ...form, zone_type: value ?? '' })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[
                      ['perimeter', 'Campus perimeter'],
                      ['gate', 'Entrance gate'],
                      ['boarding_house', 'Boarding house'],
                      ['sports_field', 'Sports field'],
                      ['satellite_campus', 'Satellite campus'],
                    ].map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="campus-zones__field">
                <Label htmlFor="campus-zone-latitude">Center latitude</Label>
                <Input
                  id="campus-zone-latitude"
                  required
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  value={form.center_lat}
                  onChange={(event) => setForm({ ...form, center_lat: event.target.value })}
                />
              </div>
              <div className="campus-zones__field">
                <Label htmlFor="campus-zone-longitude">Center longitude</Label>
                <Input
                  id="campus-zone-longitude"
                  required
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  value={form.center_lng}
                  onChange={(event) => setForm({ ...form, center_lng: event.target.value })}
                />
              </div>
              <div className="campus-zones__field campus-zones__field--radius">
                <Label htmlFor="campus-zone-radius">Radius · {form.radius_meters} m</Label>
                <input
                  id="campus-zone-radius"
                  type="range"
                  min="50"
                  max="500"
                  step="10"
                  value={form.radius_meters}
                  onChange={(event) =>
                    setForm({ ...form, radius_meters: Number(event.target.value) })
                  }
                />
              </div>
              <div className="campus-zones__field campus-zones__field--full">
                <Label htmlFor="campus-zone-polygon">Optional polygon coordinates</Label>
                <textarea
                  id="campus-zone-polygon"
                  value={form.polygon_coordinates}
                  onChange={(event) =>
                    setForm({ ...form, polygon_coordinates: event.target.value })
                  }
                  placeholder="[[ -33.9, 18.4 ], [ -33.9, 18.5 ], [ -34.0, 18.5 ], [ -33.9, 18.4 ]]"
                  rows={3}
                />
                <small>Enter a JSON array of at least four [latitude, longitude] pairs.</small>
              </div>
            </div>
            <fieldset className="campus-zones__roles">
              <legend>Permitted job roles</legend>
              {roles.length ? (
                roles.map((role) => (
                  <label key={role.id}>
                    <input
                      type="checkbox"
                      checked={form.role_ids.includes(role.id)}
                      onChange={() => toggleRole(role.id)}
                    />
                    {role.name}
                  </label>
                ))
              ) : (
                <small>Create job titles in the Job Titles tab before assigning zone access.</small>
              )}
            </fieldset>
            <div className="campus-zones__actions">
              {editingId && (
                <Button type="button" variant="outline" onClick={cancelEdit}>
                  Cancel edit
                </Button>
              )}
              <Button type="submit" disabled={saveZone.isPending}>
                {editingId ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}
                {saveZone.isPending ? 'Saving…' : editingId ? 'Update zone' : 'Add campus zone'}
              </Button>
            </div>
          </form>
        )}

        {isLoading && <p className="campus-zones__message">Loading campus zones…</p>}
        {error && (
          <p className="campus-zones__message campus-zones__message--error" role="alert">
            {error.message}
          </p>
        )}
        {!isLoading && !error && (
          <div className="campus-zones__list">
            {(zoneData.zones ?? []).map((zone) => (
              <article className="campus-zone" key={zone.id}>
                <div className="campus-zone__icon">
                  <MapPin aria-hidden="true" />
                </div>
                <div className="campus-zone__details">
                  <strong>{zone.zone_name}</strong>
                  <span>
                    {siteNames.get(zone.site_id ?? '') ?? 'Entire organization'} ·{' '}
                    {zone.zone_type.replaceAll('_', ' ')}
                  </span>
                  <span>
                    {zone.center_lat.toFixed(5)}, {zone.center_lng.toFixed(5)} ·{' '}
                    {zone.radius_meters} m
                  </span>
                  <span>
                    Roles:{' '}
                    {(rolesByZone.get(zone.id) ?? [])
                      .map((roleId) => roleNames.get(roleId) ?? 'Unknown role')
                      .join(', ') || 'All roles'}
                  </span>
                </div>
                <span
                  className={
                    zone.is_active
                      ? 'campus-zone__status'
                      : 'campus-zone__status campus-zone__status--inactive'
                  }
                >
                  {zone.is_active ? 'Active' : 'Inactive'}
                </span>
                {canWrite && (
                  <div className="campus-zone__actions">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Edit ${zone.zone_name}`}
                      onClick={() => editZone(zone)}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${zone.zone_name}`}
                      onClick={() => deleteZone.mutate(zone.id)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </article>
            ))}
            {zoneData.zones?.length === 0 && (
              <p className="campus-zones__message">No campus zones have been added.</p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
