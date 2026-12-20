import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, CheckCircle, AlertCircle, Loader2, MapPin } from 'lucide-react'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'

interface OnboardingResponse {
  organization?: {
    id: string
    auth0_org_id: string
    name: string
  }
  site?: {
    id: string
    name: string
  }
}

export const OnboardingPage: React.FC = () => {
  const { apiFetch } = useOrgApi()
  const { organization, refreshSession } = useAuth()
  const navigate = useNavigate()

  const [orgName, setOrgName] = useState(organization?.name ?? '')
  const [siteName, setSiteName] = useState('')
  const [location, setLocation] = useState('')
  const [radiusMeters, setRadiusMeters] = useState('150')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [completed, setCompleted] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    const trimmedOrgName = orgName.trim()
    const trimmedSiteName = siteName.trim()
    const trimmedLocation = location.trim()
    const parsedRadius = Number(radiusMeters)

    if (!organization?.auth0_org_id && !trimmedOrgName) {
      setErrorMessage('Enter an organization name to continue.')
      return
    }
    if (!trimmedSiteName) {
      setErrorMessage('Enter your first operational site name.')
      return
    }
    if (!Number.isFinite(parsedRadius) || parsedRadius < 25 || parsedRadius > 5000) {
      setErrorMessage('Geofence radius must be between 25 and 5,000 meters.')
      return
    }

    setIsSubmitting(true)
    try {
      const response = await apiFetch('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organization_name: trimmedOrgName || organization?.name,
          site_name: trimmedSiteName,
          location: trimmedLocation || 'Main Gate',
          radius_meters: parsedRadius,
        }),
      })

      const payload = (await response.json().catch(() => ({}))) as OnboardingResponse & {
        error?: string
      }

      if (!response.ok) {
        throw new Error(payload.error || `Onboarding failed (${response.status}).`)
      }

      await refreshSession()
      setCompleted(true)
      navigate('/app', { replace: true })
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to complete workspace onboarding.'
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8 shadow-xl space-y-6">
        <header className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <Building2 className="h-3.5 w-3.5" />
            Workspace Setup
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Configure Your First Site</h1>
          <p className="text-sm text-slate-400">
            Provision your organization profile and geofence boundary before launching live shifts.
          </p>
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="org-name" className="block text-sm font-medium text-slate-200">
              Organization Name
            </label>
            <input
              id="org-name"
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="e.g. Highveld Logistics (Pty) Ltd"
              disabled={isSubmitting}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="site-name" className="block text-sm font-medium text-slate-200">
              Primary Site Name
            </label>
            <input
              id="site-name"
              type="text"
              required
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="e.g. Pretoria Distribution Hub"
              disabled={isSubmitting}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="site-location" className="block text-sm font-medium text-slate-200">
                Address / Area
              </label>
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="site-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Samrand, Centurion"
                  disabled={isSubmitting}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pl-9 pr-3 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="radius-meters" className="block text-sm font-medium text-slate-200">
                Geofence Radius (m)
              </label>
              <input
                id="radius-meters"
                type="number"
                min={25}
                max={5000}
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(e.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
              />
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {completed && !errorMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200"
            >
              <CheckCircle className="h-4 w-4 shrink-0" />
              <span>Workspace provisioned. Redirecting…</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isSubmitting ? 'Provisioning Workspace…' : 'Complete Onboarding'}
          </button>
        </form>
      </div>
    </main>
  )
}

export default OnboardingPage
