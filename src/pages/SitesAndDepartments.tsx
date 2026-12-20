import React, { useState } from 'react'
import { MapPin, Plus, Building2, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useOrgData } from '../hooks/useOrgData'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'

export interface OrgSite {
  id: string
  name: string
  location?: string | null
  department?: string | null
  radius_meters?: number | null
}

export const SitesAndDepartmentsPage: React.FC = () => {
  const { organization, isAuthenticated } = useAuth()
  const orgId = organization?.auth0_org_id ?? null

  const { sites, refetchSites } = useOrgData() as {
    sites?: OrgSite[]
    refetchSites?: () => Promise<unknown> | void
  }
  const { apiFetch } = useOrgApi({ orgId })

  const [newSiteName, setNewSiteName] = useState('')
  const [department, setDepartment] = useState('')
  const [location, setLocation] = useState('')
  const [radiusMeters, setRadiusMeters] = useState('150')
  const [isCreating, setIsCreating] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const siteList = Array.isArray(sites) ? sites : []

  const handleCreateSite = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setStatusMessage(null)

    if (!isAuthenticated || !orgId) {
      setErrorMessage('Select or sign in to an active organization before adding a site.')
      return
    }

    const trimmedName = newSiteName.trim()
    if (trimmedName.length < 2) {
      setErrorMessage('Enter a site name (at least 2 characters).')
      return
    }

    const parsedRadius = Number(radiusMeters)
    if (!Number.isFinite(parsedRadius) || parsedRadius < 25 || parsedRadius > 5000) {
      setErrorMessage('Geofence radius must be between 25 and 5,000 meters.')
      return
    }

    setIsCreating(true)
    try {
      const response = await apiFetch('/api/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          department: department.trim() || null,
          location: location.trim() || 'Main Gate',
          radius_meters: parsedRadius,
        }),
      })

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string
        message?: string
      }

      if (!response.ok) {
        throw new Error(
          payload.error || payload.message || `Failed to create site (${response.status}).`
        )
      }

      setNewSiteName('')
      setDepartment('')
      setLocation('')
      setRadiusMeters('150')
      setStatusMessage(`Added site "${trimmedName}".`)

      if (refetchSites) {
        await refetchSites()
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to create site.')
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <section className="space-y-6 text-slate-100">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
          Geofences &amp; Cost Centres
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Sites &amp; Departments</h1>
        <p className="text-sm text-slate-400">
          Configure operational locations and departments for{' '}
          <span className="text-slate-200">{organization?.name ?? 'your organization'}</span>.
        </p>
      </header>

      <form
        onSubmit={(e) => void handleCreateSite(e)}
        className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label htmlFor="site-name" className="block text-sm font-medium text-slate-200">
              Site Name
            </label>
            <input
              id="site-name"
              type="text"
              required
              value={newSiteName}
              onChange={(e) => setNewSiteName(e.target.value)}
              placeholder="e.g. Menlyn Campus"
              disabled={isCreating}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="site-department" className="block text-sm font-medium text-slate-200">
              Department
            </label>
            <input
              id="site-department"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g. Operations"
              disabled={isCreating}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="site-location" className="block text-sm font-medium text-slate-200">
              Location
            </label>
            <input
              id="site-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Pretoria East"
              disabled={isCreating}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="site-radius" className="block text-sm font-medium text-slate-200">
              Radius (m)
            </label>
            <input
              id="site-radius"
              type="number"
              min={25}
              max={5000}
              value={radiusMeters}
              onChange={(e) => setRadiusMeters(e.target.value)}
              disabled={isCreating}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && !errorMessage && (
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
          disabled={isCreating || !orgId}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isCreating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {isCreating ? 'Adding Site…' : 'Add Site'}
        </button>
      </form>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {siteList.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
            No sites configured for this organization yet.
          </div>
        ) : (
          siteList.map((site) => (
            <article
              key={site.id}
              className="rounded-2xl border border-slate-800 bg-slate-900 p-5 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-100">{site.name}</h2>
                <MapPin className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              </div>
              <p className="text-sm text-slate-400">{site.location || 'Location not set'}</p>
              <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-slate-500" />
                  {site.department || 'General'}
                </span>
                <span>
                  {site.radius_meters ? `${site.radius_meters}m geofence` : 'Default radius'}
                </span>
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  )
}

export default SitesAndDepartmentsPage
