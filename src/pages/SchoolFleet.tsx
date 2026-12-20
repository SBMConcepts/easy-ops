/* eslint-disable react-hooks/set-state-in-effect */
import React, { useCallback, useEffect, useState } from 'react'
import { Bus, ShieldAlert, CheckCircle2, Loader2, Plus, RefreshCw } from 'lucide-react'
import { useDatabase } from '../contexts/DatabaseContext'
import { useAuth } from '../contexts/AuthContext'

export interface SchoolFleetVehicle {
  id: string
  org_id: string
  vehicle_reg: string
  route_name?: string | null
  capacity?: number | null
  status: 'active' | 'maintenance' | 'flagged' | string
  created_at?: string
}

const FLEET_STATUS_CLASSES: Record<string, string> = {
  active: 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300',
  maintenance: 'border-amber-500/40 bg-amber-950/50 text-amber-300',
  flagged: 'border-red-500/40 bg-red-950/50 text-red-300',
}

export const SchoolFleetPage: React.FC = () => {
  const { supabase, isReady: isDbReady, error: dbError } = useDatabase()
  const { organization } = useAuth()
  const orgId = organization?.auth0_org_id ?? null

  const [vehicleReg, setVehicleReg] = useState('')
  const [routeName, setRouteName] = useState('')
  const [capacity, setCapacity] = useState('22')
  const [status, setStatus] = useState<'active' | 'maintenance' | 'flagged'>('active')
  const [vehicles, setVehicles] = useState<SchoolFleetVehicle[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const fetchFleet = useCallback(
    async (
      targetOrgId: string,
      options?: { clearError?: boolean; isCancelled?: () => boolean }
    ) => {
      if (!supabase) return

      const shouldClearError = options?.clearError ?? true
      if (shouldClearError) {
        setErrorMessage(null)
      }
      setIsLoading(true)

      try {
        const { data, error } = await supabase
          .from('school_fleet' as never)
          .select('*')
          .eq('org_id', targetOrgId)
          .order('created_at', { ascending: false })

        if (options?.isCancelled?.()) return

        if (error) {
          throw new Error(error.message)
        }

        setVehicles((data as SchoolFleetVehicle[]) ?? [])
      } catch (err: unknown) {
        if (options?.isCancelled?.()) return
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load school fleet vehicles.'
        )
      } finally {
        if (!options?.isCancelled?.()) {
          setIsLoading(false)
        }
      }
    },
    [supabase]
  )

  useEffect(() => {
    if (!supabase || !isDbReady || !orgId) {
      setVehicles([])
      setErrorMessage(null)
      return
    }

    let cancelled = false
    void fetchFleet(orgId, {
      clearError: true,
      isCancelled: () => cancelled,
    })

    return () => {
      cancelled = true
    }
  }, [fetchFleet, isDbReady, orgId, supabase])

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setStatusMessage(null)

    if (!supabase) {
      setErrorMessage(dbError ?? 'Database client is not configured.')
      return
    }

    if (!orgId) {
      setErrorMessage('Select or provision an active organization before adding a vehicle.')
      return
    }

    const normalizedReg = vehicleReg.trim().toUpperCase().replace(/\s+/g, ' ')
    if (normalizedReg.length < 4) {
      setErrorMessage('Enter a valid vehicle registration number.')
      return
    }

    const parsedCapacity = Number(capacity)
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1 || parsedCapacity > 120) {
      setErrorMessage('Passenger capacity must be a whole number between 1 and 120.')
      return
    }

    setIsSaving(true)
    try {
      const { error } = await supabase.from('school_fleet' as never).insert({
        org_id: orgId,
        vehicle_reg: normalizedReg,
        route_name: routeName.trim() || null,
        capacity: parsedCapacity,
        status,
      } as never)

      if (error) {
        const pgCode = (error as { code?: string }).code
        if (pgCode === '23505') {
          throw new Error(`Vehicle ${normalizedReg} is already registered for this organization.`)
        }
        throw new Error(error.message)
      }

      setVehicleReg('')
      setRouteName('')
      setStatus('active')
      setStatusMessage(`Registered ${normalizedReg} in fleet.`)
      await fetchFleet(orgId, { clearError: false })
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to register vehicle.')
    } finally {
      setIsSaving(false)
    }
  }

  const flaggedCount = vehicles.filter((v) => v.status !== 'active').length
  const combinedError = errorMessage ?? dbError

  return (
    <section className="space-y-6 text-slate-100">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Scholar Transport
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">School Fleet Registry</h1>
          <p className="text-sm text-slate-400">
            Track buses, routes, and safety readiness for{' '}
            <span className="text-slate-200">{organization?.name ?? 'your organization'}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (orgId) void fetchFleet(orgId, { clearError: true })
          }}
          disabled={isLoading || !orgId || !supabase}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh Fleet
        </button>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Registered Vehicles</p>
          <p className="mt-1 text-2xl font-semibold">{vehicles.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Maintenance / Flagged</p>
          <p className="mt-1 text-2xl font-semibold text-amber-300">{flaggedCount}</p>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleAddVehicle(e)}
        className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label htmlFor="vehicle-reg" className="block text-sm font-medium text-slate-200">
              Registration Plate
            </label>
            <input
              id="vehicle-reg"
              type="text"
              required
              value={vehicleReg}
              onChange={(e) => setVehicleReg(e.target.value)}
              placeholder="e.g. CA 412-889"
              disabled={isSaving}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 uppercase focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="route-name" className="block text-sm font-medium text-slate-200">
              Route Name
            </label>
            <input
              id="route-name"
              type="text"
              value={routeName}
              onChange={(e) => setRouteName(e.target.value)}
              placeholder="e.g. Hatfield Loop A"
              disabled={isSaving}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <label htmlFor="fleet-capacity" className="block text-sm font-medium text-slate-200">
                Seats
              </label>
              <input
                id="fleet-capacity"
                type="number"
                min={1}
                max={120}
                step={1}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                disabled={isSaving}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fleet-status" className="block text-sm font-medium text-slate-200">
                Status
              </label>
              <select
                id="fleet-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'maintenance' | 'flagged')}
                disabled={isSaving}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
              >
                <option value="active">Active</option>
                <option value="maintenance">Maintenance</option>
                <option value="flagged">Flagged</option>
              </select>
            </div>
          </div>
        </div>

        {combinedError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-red-400" />
            <span>{combinedError}</span>
          </div>
        )}

        {statusMessage && !combinedError && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isSaving || !orgId || !supabase}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {isSaving ? 'Saving Vehicle…' : 'Register Vehicle'}
        </button>
      </form>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
        {isLoading ? (
          <div className="flex items-center gap-2.5 p-6 text-sm text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            Loading fleet records…
          </div>
        ) : vehicles.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">
            No vehicles registered for this organization yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 bg-slate-950/50 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Registration</th>
                  <th className="px-4 py-3">Route</th>
                  <th className="px-4 py-3">Capacity</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {vehicles.map((vehicle) => {
                  const badgeClass =
                    FLEET_STATUS_CLASSES[vehicle.status] ??
                    'border-slate-700 bg-slate-800 text-slate-300'
                  return (
                    <tr key={vehicle.id} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-medium text-slate-100">
                        <span className="inline-flex items-center gap-2">
                          <Bus className="h-4 w-4 text-emerald-400" />
                          {vehicle.vehicle_reg}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-300">
                        {vehicle.route_name || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{vehicle.capacity ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${badgeClass}`}
                        >
                          {vehicle.status}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}

export default SchoolFleetPage
