import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { ShieldCheck, AlertTriangle, FileText, Scale, Loader2 } from 'lucide-react'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'

export interface ComplianceRule {
  id: string
  rule_name: string
  statute: string
  threshold: string
  status: 'compliant' | 'warning' | 'violation'
  affected_workers_count: number
}

function statusBadge(status: ComplianceRule['status']) {
  switch (status) {
    case 'compliant':
      return {
        label: 'Compliant',
        classes: 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300',
        Icon: ShieldCheck,
      }
    case 'warning':
      return {
        label: 'Warning',
        classes: 'border-amber-500/40 bg-amber-950/50 text-amber-300',
        Icon: AlertTriangle,
      }
    case 'violation':
      return {
        label: 'Violation',
        classes: 'border-red-500/40 bg-red-950/50 text-red-300',
        Icon: Scale,
      }
  }
}

export const CompliancePage: React.FC = () => {
  const { organization, isAuthenticated } = useAuth()
  const orgId = organization?.auth0_org_id ?? null
  const { apiFetch } = useOrgApi({ orgId })

  const {
    data: rules = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<ComplianceRule[]>({
    queryKey: ['compliance-rules', orgId],
    enabled: isAuthenticated && Boolean(orgId),
    queryFn: async () => {
      const response = await apiFetch('/api/compliance', {
        method: 'GET',
        cache: 'no-store',
      })

      if (!response.ok) {
        let message = `Failed to load compliance rules (${response.status}).`
        try {
          const payload = (await response.json()) as { error?: string; message?: string }
          message = payload.error || payload.message || message
        } catch {
          // Non-JSON error response
        }
        const err = new Error(message) as Error & { status?: number }
        err.status = response.status
        throw err
      }

      const payload = (await response.json()) as ComplianceRule[] | { rules?: ComplianceRule[] }
      return Array.isArray(payload) ? payload : (payload.rules ?? [])
    },
  })

  const violationCount = rules.filter((r) => r.status === 'violation').length
  const warningCount = rules.filter((r) => r.status === 'warning').length

  return (
    <section className="space-y-6 text-slate-100">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Statutory Monitoring
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Compliance &amp; BCEA Checks</h1>
          <p className="text-sm text-slate-400">
            Live threshold evaluation for {organization?.name ?? 'your organization'}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 disabled:opacity-60"
        >
          <FileText className="h-4 w-4" />
          Refresh Rules
        </button>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Active Rules</p>
          <p className="mt-1 text-2xl font-semibold">{rules.length}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Warnings</p>
          <p className="mt-1 text-2xl font-semibold text-amber-300">{warningCount}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Violations</p>
          <p className="mt-1 text-2xl font-semibold text-red-300">{violationCount}</p>
        </div>
      </div>

      {isLoading && (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          Loading compliance rules…
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/40 bg-red-950/50 p-4 text-sm text-red-200"
        >
          {error instanceof Error ? error.message : 'Unable to load compliance rules.'}
        </div>
      )}

      {!isLoading && !isError && rules.length === 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-400">
          No compliance rules are configured for this organization yet.
        </div>
      )}

      {!isLoading && !isError && rules.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Rule</th>
                <th className="px-4 py-3">Statute</th>
                <th className="px-4 py-3">Threshold</th>
                <th className="px-4 py-3">Affected Workers</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rules.map((rule) => {
                const badge = statusBadge(rule.status)
                const Icon = badge.Icon
                return (
                  <tr key={rule.id} className="hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium text-slate-100">{rule.rule_name}</td>
                    <td className="px-4 py-3 text-slate-300">{rule.statute}</td>
                    <td className="px-4 py-3 text-slate-300">{rule.threshold}</td>
                    <td className="px-4 py-3 text-slate-300">{rule.affected_workers_count}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badge.classes}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {badge.label}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default CompliancePage
