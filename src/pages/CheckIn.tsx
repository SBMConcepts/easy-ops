/* eslint-disable react-hooks/set-state-in-effect */
import React, { useEffect, useState } from 'react'
import { QrCode, MapPin, Camera, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react'
import { useOrgData } from '../hooks/useOrgData'

interface OrgSiteOption {
  id: string
  name: string
  location?: string | null
  radius_meters?: number | null
}

interface GeoCoords {
  latitude: number
  longitude: number
  accuracy?: number
}

interface ClockInResult {
  record_id?: string
  site_name?: string
  clock_in?: string
}

export const CheckInPage: React.FC = () => {
  const { sites, clockIn, isClockingIn } = useOrgData() as unknown as {
    sites: OrgSiteOption[]
    clockIn: (payload: {
      site_id: string
      method: 'gps' | 'qr' | 'selfie'
      latitude?: number
      longitude?: number
      accuracy_meters?: number
    }) => Promise<ClockInResult | undefined>
    isClockingIn: boolean
  }

  const [selectedSiteId, setSelectedSiteId] = useState<string>('')
  const [coords, setCoords] = useState<GeoCoords | null>(null)
  const [geoStatus, setGeoStatus] = useState<'idle' | 'locating' | 'ready' | 'denied'>('idle')
  const [method, setMethod] = useState<'gps' | 'qr' | 'selfie'>('gps')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<ClockInResult | null>(null)

  useEffect(() => {
    if (sites.length === 0) {
      setSelectedSiteId('')
      return
    }
    const stillExists = sites.some((site) => site.id === selectedSiteId)
    if (!selectedSiteId || !stillExists) {
      setSelectedSiteId(sites[0]!.id)
    }
  }, [sites, selectedSiteId])

  const requestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus('denied')
      setErrorMessage('Geolocation is not supported on this device. Use Site QR or Selfie.')
      return
    }

    setGeoStatus('locating')
    setErrorMessage(null)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        })
        setGeoStatus('ready')
      },
      (err) => {
        setGeoStatus('denied')
        setErrorMessage(
          err.message || 'Location access was denied. Enable GPS or switch to Site QR / Selfie.'
        )
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 }
    )
  }

  const handleClockIn = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setReceipt(null)

    if (!selectedSiteId) {
      setErrorMessage('Please select a site before clocking in.')
      return
    }

    if (method === 'gps' && !coords) {
      setErrorMessage('Capture your GPS coordinates first, or switch to Site QR / Selfie.')
      return
    }

    try {
      const result = await clockIn({
        site_id: selectedSiteId,
        method,
        ...(method === 'gps' && coords
          ? {
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracy_meters: coords.accuracy,
            }
          : {}),
      })

      setReceipt(result ?? { clock_in: new Date().toISOString() })
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to complete clock-in. Please try again.'
      )
    }
  }

  const selectedSite = sites.find((s) => s.id === selectedSiteId)

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-10 flex items-center justify-center">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8 shadow-xl space-y-6">
        <header className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Field Attendance
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Site Check-In</h1>
          <p className="text-sm text-slate-400">
            Select your active site and confirm verification to start your shift.
          </p>
        </header>

        <form onSubmit={(e) => void handleClockIn(e)} className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="site-select" className="block text-sm font-medium text-slate-200">
              Organization Site
            </label>
            <select
              id="site-select"
              value={selectedSiteId}
              onChange={(e) => {
                setSelectedSiteId(e.target.value)
                setReceipt(null)
              }}
              disabled={sites.length === 0 || isClockingIn}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            >
              {sites.length === 0 ? (
                <option value="">No sites available</option>
              ) : (
                sites.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                    {site.location ? ` — ${site.location}` : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="Verification method">
            <button
              type="button"
              onClick={() => {
                setMethod('gps')
                requestLocation()
              }}
              className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-medium transition ${
                method === 'gps'
                  ? 'border-emerald-400 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
              }`}
            >
              <MapPin className="h-4 w-4" />
              GPS Geofence
            </button>

            <button
              type="button"
              onClick={() => {
                setMethod('qr')
                setErrorMessage(null)
              }}
              className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-medium transition ${
                method === 'qr'
                  ? 'border-emerald-400 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
              }`}
            >
              <QrCode className="h-4 w-4" />
              Site QR
            </button>

            <button
              type="button"
              onClick={() => {
                setMethod('selfie')
                setErrorMessage(null)
              }}
              className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-medium transition ${
                method === 'selfie'
                  ? 'border-emerald-400 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
              }`}
            >
              <Camera className="h-4 w-4" />
              Selfie
            </button>
          </div>

          {method === 'gps' && coords && (
            <p className="text-xs text-slate-400">
              GPS captured: {coords.latitude.toFixed(5)}, {coords.longitude.toFixed(5)}
              {coords.accuracy ? ` (±${Math.round(coords.accuracy)}m)` : ''}
              {selectedSite?.radius_meters ? ` · Target ${selectedSite.radius_meters}m` : ''}
            </p>
          )}
          {method === 'gps' && geoStatus === 'locating' && (
            <p className="text-xs text-slate-400">Capturing device coordinates…</p>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {receipt && (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
              <div>
                <p className="font-medium">
                  Clocked in at {receipt.site_name ?? selectedSite?.name ?? 'site'}
                </p>
                {receipt.record_id && (
                  <p className="text-xs text-emerald-300/80">Record ID: {receipt.record_id}</p>
                )}
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isClockingIn || !selectedSiteId || (method === 'gps' && !coords)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isClockingIn && <Loader2 className="h-4 w-4 animate-spin" />}
            {isClockingIn ? 'Recording Clock-In…' : 'Clock In Now'}
          </button>
        </form>
      </div>
    </main>
  )
}

export default CheckInPage
