/* eslint-disable react-hooks/set-state-in-effect */
import React, { useCallback, useEffect, useState } from 'react'
import { ShieldCheck, AlertTriangle, CheckCircle2, Loader2, Plus, RefreshCw } from 'lucide-react'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'

export interface SafetyChecklist {
  id: string
  name: string
  site_name?: string | null
  status: 'passed' | 'action_required' | 'open' | string
  items_passed: number
  items_total: number
  created_at?: string
}

const DEFAULT_ITEMS = [
  'PPE compliance verified on site',
  'Emergency exits and signage unobstructed',
  'First-aid kit and fire extinguishers inspected',
  'Geofence & lone-worker check-in active',
] as const

export const SafetyOpsPage: React.FC = () => {
  const { organization, isAuthenticated } = useAuth()
  const orgId = organization?.auth0_org_id ?? null
  const { apiFetch } = useOrgApi({ orgId })

  const [checklistName, setChecklistName] = useState('')
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(DEFAULT_ITEMS.map((item) => [item, false]))
  )
  const [checklists, setChecklists] = useState<SafetyChecklist[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const loadChecklists = useCallback(async () => {
    if (!isAuthenticated || !orgId) return

    setIsLoading(true)
    setErrorMessage(null)
    try {
      const response = await apiFetch('/api/safety/checklists', {
        method: 'GET',
        cache: 'no-store',
      })

      if (!response.ok) {
        if (response.status === 404) {
          setChecklists([])
          return
        }
        let message = `Unable to load safety checklists (${response.status}).`
        try {
          const payload = (await response.json()) as { error?: string; message?: string }
          message = payload.error || payload.message || message
        } catch {
          // Non-JSON error body
        }
        throw new Error(message)
      }

      const payload = (await response.json()) as
        SafetyChecklist[] | { checklists?: SafetyChecklist[] }
      setChecklists(Array.isArray(payload) ? payload : (payload.checklists ?? []))
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load safety checklists.')
    } finally {
      setIsLoading(false)
    }
  }, [apiFetch, isAuthenticated, orgId])

  useEffect(() => {
    void loadChecklists()
  }, [loadChecklists])

  const toggleItem = (label: string) => {
    setCheckedItems((prev) => ({ ...prev, [label]: !prev[label] }))
  }

  const handleCreateChecklist = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setStatusMessage(null)

    const trimmedName = checklistName.trim()
    if (!trimmedName) {
      setErrorMessage('Enter a checklist or inspection title.')
      return
    }

    const passedCount = DEFAULT_ITEMS.filter((item) => checkedItems[item]).length
    const totalCount = DEFAULT_ITEMS.length
    const status = passedCount === totalCount ? 'passed' : 'action_required'

    setIsSubmitting(true)
    try {
      const response = await apiFetch('/api/safety/checklists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          status,
          items_passed: passedCount,
          items_total: totalCount,
          items: DEFAULT_ITEMS.map((label) => ({
            label,
            passed: Boolean(checkedItems[label]),
          })),
        }),
      })

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string
        message?: string
        checklist?: SafetyChecklist
      }

      if (!response.ok) {
        throw new Error(payload.error || payload.message || `Save failed (${response.status}).`)
      }

      setChecklistName('')
      setCheckedItems(Object.fromEntries(DEFAULT_ITEMS.map((item) => [item, false])))
      setStatusMessage(`Saved safety inspection "${trimmedName}".`)
      await loadChecklists()
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save safety checklist.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const passedCount = DEFAULT_ITEMS.filter((item) => checkedItems[item]).length

  return (
    <section className="space-y-6 text-slate-100">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            OHS &amp; Site Controls
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Safety Operations</h1>
          <p className="text-sm text-slate-400">
            Run shift-start safety inspections for{' '}
            <span className="text-slate-200">{organization?.name ?? 'your organization'}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadChecklists()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh Logs
        </button>
      </header>

      <form
        onSubmit={(e) => void handleCreateChecklist(e)}
        className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-5"
      >
        <div className="space-y-1.5">
          <label htmlFor="checklist-name" className="block text-sm font-medium text-slate-200">
            Inspection / Checklist Name
          </label>
          <input
            id="checklist-name"
            type="text"
            required
            value={checklistName}
            onChange={(e) => setChecklistName(e.target.value)}
            placeholder="e.g. Night Shift Gate A Walkthrough"
            disabled={isSubmitting}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium text-slate-200">
            Verification Items ({passedCount}/{DEFAULT_ITEMS.length} passed)
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {DEFAULT_ITEMS.map((item) => {
              const checked = Boolean(checkedItems[item])
              return (
                <label
                  key={item}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition ${
                    checked
                      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-100'
                      : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleItem(item)}
                    disabled={isSubmitting}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  <span>{item}</span>
                </label>
              )
            })}
          </div>
        </fieldset>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-red-400" />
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
          disabled={isSubmitting || !orgId}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          {isSubmitting ? 'Saving Inspection…' : 'Record Safety Check'}
        </button>
      </form>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-800 px-5 py-3.5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Recent Inspections</h2>
          <span className="text-xs text-slate-400">{checklists.length} logged</span>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2.5 p-6 text-sm text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            Loading safety checklists…
          </div>
        ) : checklists.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">
            No safety checklists recorded for this organization yet.
          </div>
        ) : (
          <ul className="divide-y divide-slate-800">
            {checklists.map((entry) => {
              const isPassed = entry.status === 'passed'
              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-100">{entry.name}</p>
                    <p className="text-xs text-slate-400">
                      {entry.items_passed}/{entry.items_total} items passed
                      {entry.site_name ? ` · ${entry.site_name}` : ''}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 self-start rounded-full border px-2.5 py-0.5 text-xs font-medium sm:self-center ${
                      isPassed
                        ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
                        : 'border-amber-500/40 bg-amber-950/50 text-amber-300'
                    }`}
                  >
                    {isPassed ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    {isPassed ? 'Passed' : 'Action Required'}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </section>
  )
}

export default SafetyOpsPage
