/* eslint-disable react-hooks/set-state-in-effect */
import React, { useCallback, useEffect, useState } from 'react'
import { GraduationCap, RefreshCw, CheckCircle, Database, AlertCircle } from 'lucide-react'
import { useDatabase } from '../contexts/DatabaseContext'
import { useAuth } from '../contexts/AuthContext'

type EducationProviderId = 'sams' | 'd6' | 'canvas' | 'google_classroom'

interface EducationProviderOption {
  id: EducationProviderId
  name: string
  region: string
  description: string
}

interface IntegrationRow {
  provider: EducationProviderId
  status: string
  last_synced_at: string | null
}

const PROVIDERS: readonly EducationProviderOption[] = [
  {
    id: 'sams',
    name: 'SA-SAMS',
    region: 'South Africa (DBE)',
    description: 'School administration, learner rolls, and educator roster sync.',
  },
  {
    id: 'd6',
    name: 'D6 Connect',
    region: 'South Africa',
    description: 'Campus communications, guardian notices, and attendance feeds.',
  },
  {
    id: 'google_classroom',
    name: 'Google Workspace for Education',
    region: 'Global / OIDC',
    description: 'Directory groups, courses, and co-teacher assignments.',
  },
  {
    id: 'canvas',
    name: 'Canvas LMS',
    region: 'Global / LTI',
    description: 'Term rosters, sections, and institutional sub-accounts.',
  },
] as const

export const EducationConnectPage: React.FC = () => {
  const { supabase, isReady: isDbReady, error: dbError } = useDatabase()
  const { organization } = useAuth()
  const orgId = organization?.auth0_org_id ?? null

  const [selectedProvider, setSelectedProvider] = useState<EducationProviderId>('sams')
  const [integrations, setIntegrations] = useState<
    Partial<Record<EducationProviderId, IntegrationRow>>
  >({})
  const [isLoadingState, setIsLoadingState] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const activeProvider =
    PROVIDERS.find((provider) => provider.id === selectedProvider) ?? PROVIDERS[0]!
  const activeIntegration = integrations[selectedProvider]

  const loadIntegrations = useCallback(
    async (targetOrgId: string, isCancelled?: () => boolean) => {
      if (!supabase) return

      setIsLoadingState(true)
      try {
        const { data, error } = await supabase
          .from('education_integrations' as never)
          .select('provider, status, last_synced_at')
          .eq('org_id', targetOrgId)

        if (isCancelled?.()) return
        if (error) throw new Error(error.message)

        const map: Partial<Record<EducationProviderId, IntegrationRow>> = {}
        for (const row of (data as IntegrationRow[]) ?? []) {
          map[row.provider] = row
        }
        setIntegrations(map)
      } catch (err: unknown) {
        if (isCancelled?.()) return
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load existing education integrations.'
        )
      } finally {
        if (!isCancelled?.()) {
          setIsLoadingState(false)
        }
      }
    },
    [supabase]
  )

  useEffect(() => {
    if (!supabase || !isDbReady || !orgId) {
      setIntegrations({})
      setErrorMessage(null)
      return
    }
    let cancelled = false
    void loadIntegrations(orgId, () => cancelled)
    return () => {
      cancelled = true
    }
  }, [isDbReady, loadIntegrations, orgId, supabase])

  const handleSync = async () => {
    setErrorMessage(null)
    setStatusMessage(null)

    if (!supabase) {
      setErrorMessage(dbError ?? 'Database client is not configured.')
      return
    }

    if (!orgId) {
      setErrorMessage('Select or provision an active organization before syncing.')
      return
    }

    setIsSyncing(true)
    const syncedIso = new Date().toISOString()

    try {
      const { error } = await supabase.from('education_integrations' as never).upsert(
        {
          org_id: orgId,
          provider: selectedProvider,
          status: 'connected',
          last_synced_at: syncedIso,
        } as never,
        { onConflict: 'org_id,provider' }
      )

      if (error) {
        throw new Error(error.message)
      }

      setIntegrations((prev) => ({
        ...prev,
        [selectedProvider]: {
          provider: selectedProvider,
          status: 'connected',
          last_synced_at: syncedIso,
        },
      }))
      setStatusMessage(
        `${activeProvider.name} sync recorded at ${new Date(syncedIso).toLocaleTimeString('en-ZA')}.`
      )
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to synchronize education integration.'
      )
    } finally {
      setIsSyncing(false)
    }
  }

  const combinedError = errorMessage ?? dbError

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-12">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <GraduationCap className="h-3.5 w-3.5" />
            Education Connect
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">
            Connect Student &amp; Roster Systems
          </h1>
          <p className="text-sm text-slate-400">
            Link school administration and LMS platforms to{' '}
            <span className="text-slate-200">{organization?.name ?? 'your workspace'}</span>.
          </p>
        </header>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2" aria-label="Providers">
          {PROVIDERS.map((provider) => {
            const isSelected = provider.id === selectedProvider
            const existing = integrations[provider.id]
            return (
              <button
                key={provider.id}
                type="button"
                onClick={() => {
                  setSelectedProvider(provider.id)
                  setErrorMessage(null)
                  setStatusMessage(null)
                }}
                className={`rounded-2xl border p-5 text-left transition ${
                  isSelected
                    ? 'border-emerald-400 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-900 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-100">{provider.name}</h2>
                  <span className="text-xs text-slate-400">{provider.region}</span>
                </div>
                <p className="mt-2 text-sm text-slate-400">{provider.description}</p>
                {existing?.last_synced_at && (
                  <p className="mt-3 text-xs text-emerald-300">
                    Connected · Last sync{' '}
                    {new Date(existing.last_synced_at).toLocaleTimeString('en-ZA')}
                  </p>
                )}
              </button>
            )
          })}
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
                <Database className="h-4 w-4 text-emerald-400" />
                Selected: {activeProvider.name}
              </div>
              <p className="text-xs text-slate-400">
                Scoped Supabase JWT RLS enforces <code className="text-slate-300">org_id</code>{' '}
                isolation on <code className="text-slate-300">education_integrations</code>.
                {isLoadingState ? ' Loading status…' : ''}
                {activeIntegration?.last_synced_at
                  ? ` Last synced: ${new Date(activeIntegration.last_synced_at).toLocaleString('en-ZA')}.`
                  : ''}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={isSyncing || !orgId || !supabase || !isDbReady}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Syncing…' : 'Sync Connector'}
            </button>
          </div>

          {combinedError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{combinedError}</span>
            </div>
          )}

          {statusMessage && !combinedError && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200"
            >
              <CheckCircle className="h-4 w-4 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

export default EducationConnectPage
