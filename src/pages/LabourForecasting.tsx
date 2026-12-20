import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { TrendingUp, AlertTriangle, Calendar, Loader2, RefreshCw } from 'lucide-react'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'

export type ForecastHorizon = '7d' | '30d' | '90d'

export interface ForecastData {
  horizon: string
  predicted_headcount: number
  recommended_shifts: number
  understaffing_risk_pct: number
}

const HORIZONS: readonly { value: ForecastHorizon; label: string }[] = [
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '90d', label: '90 Days' },
] as const

export const LabourForecastingPage: React.FC = () => {
  const { organization, isAuthenticated } = useAuth()
  const orgId = organization?.auth0_org_id ?? null
  const { apiFetch } = useOrgApi({ orgId })

  const [horizon, setHorizon] = useState<ForecastHorizon>('30d')

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<ForecastData>({
    queryKey: ['labour-forecast', orgId, horizon],
    enabled: isAuthenticated && Boolean(orgId),
    queryFn: async () => {
      const response = await apiFetch(
        `/api/forecasts/labour?horizon=${encodeURIComponent(horizon)}`,
        { method: 'GET', cache: 'no-store' }
      )

      if (!response.ok) {
        let message = `Failed to load labour forecast (${response.status}).`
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

      const payload = (await response.json()) as ForecastData | { forecast?: ForecastData }
      return 'forecast' in payload && payload.forecast
        ? payload.forecast
        : (payload as ForecastData)
    },
  })

  const riskPct = Number.isFinite(data?.understaffing_risk_pct)
    ? Math.max(0, Math.min(100, data!.understaffing_risk_pct))
    : 0

  return (
    <section className="space-y-6 text-slate-100">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Capacity Planning
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Labour Forecasting</h1>
          <p className="text-sm text-slate-400">
            Projected headcount and shift coverage for {organization?.name ?? 'your organization'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1"
            role="group"
            aria-label="Forecast horizon"
          >
            {HORIZONS.map((item) => {
              const active = item.value === horizon
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setHorizon(item.value)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isLoading || isFetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </header>

      {isLoading && (
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
          Calculating {horizon} labour forecast…
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/40 bg-red-950/50 p-4 text-sm text-red-200"
        >
          {error instanceof Error ? error.message : 'Unable to load labour forecast.'}
        </div>
      )}

      {!isLoading && !isError && data && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Predicted Headcount</span>
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="text-3xl font-semibold text-slate-100">{data.predicted_headcount}</p>
            <p className="text-xs text-slate-400">Horizon: {data.horizon || horizon}</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Recommended Shifts</span>
              <Calendar className="h-4 w-4 text-sky-400" />
            </div>
            <p className="text-3xl font-semibold text-slate-100">{data.recommended_shifts}</p>
            <p className="text-xs text-slate-400">Balanced against BCEA overtime limits</p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Understaffing Risk</span>
              <AlertTriangle
                className={`h-4 w-4 ${
                  riskPct >= 25
                    ? 'text-red-400'
                    : riskPct >= 10
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              />
            </div>
            <p
              className={`text-3xl font-semibold ${
                riskPct >= 25
                  ? 'text-red-300'
                  : riskPct >= 10
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
            >
              {riskPct.toFixed(1)}%
            </p>
            <p className="text-xs text-slate-400">Threshold alert above 25%</p>
          </div>
        </div>
      )}
    </section>
  )
}

export default LabourForecastingPage
