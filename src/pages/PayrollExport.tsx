import React, { useState } from 'react'
import { Download, FileSpreadsheet, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'

export type PayrollFormat = 'sage' | 'xero' | 'payspace' | 'emp201'

interface FormatOption {
  id: PayrollFormat
  label: string
  extension: string
  description: string
}

const FORMAT_OPTIONS: readonly FormatOption[] = [
  {
    id: 'sage',
    label: 'Sage VIP / 300 People',
    extension: 'csv',
    description: 'Standard SA earnings, overtime, and deduction columns.',
  },
  {
    id: 'payspace',
    label: 'PaySpace',
    extension: 'csv',
    description: 'Pay-run import template with cost-centre and site codes.',
  },
  {
    id: 'xero',
    label: 'Xero Payroll',
    extension: 'csv',
    description: 'Timesheet & earnings batch compatible with Xero imports.',
  },
  {
    id: 'emp201',
    label: 'SARS EMP201 Summary',
    extension: 'csv',
    description: 'Statutory PAYE, UIF, and SDL reconciliation extract.',
  },
] as const

function currentMonthValue(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${now.getFullYear()}-${month}`
}

function parseFilenameFromHeader(headerValue: string | null, fallback: string): string {
  if (!headerValue) return fallback
  const match = /filename\*?=(?:UTF-8''|")?([^";]+)"?/i.exec(headerValue)
  if (!match?.[1]) return fallback
  return decodeURIComponent(match[1]).replace(/[/\\]/g, '_')
}

export const PayrollExportPage: React.FC = () => {
  const { organization, isAuthenticated } = useAuth()
  const orgId = organization?.auth0_org_id ?? null
  const { apiFetch } = useOrgApi({ orgId })

  const [format, setFormat] = useState<PayrollFormat>('sage')
  const [payPeriod, setPayPeriod] = useState<string>(currentMonthValue)
  const [isExporting, setIsExporting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [lastExportName, setLastExportName] = useState<string | null>(null)

  const selectedOption = FORMAT_OPTIONS.find((item) => item.id === format) ?? FORMAT_OPTIONS[0]!

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setLastExportName(null)

    if (!isAuthenticated || !orgId) {
      setErrorMessage('Sign in with an active organization before exporting payroll.')
      return
    }

    setIsExporting(true)
    try {
      const query = new URLSearchParams({
        format,
        period: payPeriod,
      })

      const response = await apiFetch(`/api/payroll/export?${query.toString()}`, {
        method: 'GET',
        cache: 'no-store',
      })

      if (!response.ok) {
        let message = `Payroll export failed (${response.status}).`
        try {
          const payload = (await response.json()) as { error?: string; message?: string }
          message = payload.error || payload.message || message
        } catch {
          // Non-JSON error body
        }
        const err = new Error(message) as Error & { status?: number }
        err.status = response.status
        throw err
      }

      const blob = await response.blob()
      const fallbackName = `easyops-${format}-${payPeriod}.${selectedOption.extension}`
      const filename = parseFilenameFromHeader(
        response.headers.get('Content-Disposition'),
        fallbackName
      )

      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = filename
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(objectUrl)

      setLastExportName(filename)
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to generate payroll export.')
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <section className="space-y-6 text-slate-100">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
          Payroll &amp; Statutory Extracts
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Payroll Export</h1>
        <p className="text-sm text-slate-400">
          Generate approved shift and BCEA overtime exports for{' '}
          <span className="text-slate-200">{organization?.name ?? 'your organization'}</span>.
        </p>
      </header>

      <form
        onSubmit={(e) => void handleExport(e)}
        className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-6"
      >
        <div
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          role="radiogroup"
          aria-label="Payroll format"
        >
          {FORMAT_OPTIONS.map((option) => {
            const active = option.id === format
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setFormat(option.id)
                  setErrorMessage(null)
                }}
                className={`rounded-xl border p-4 text-left transition ${
                  active
                    ? 'border-emerald-400 bg-emerald-500/10'
                    : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-100">
                    <FileSpreadsheet className="h-4 w-4 text-emerald-400" />
                    {option.label}
                  </span>
                  <span className="text-[11px] uppercase text-slate-400">.{option.extension}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">{option.description}</p>
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <label htmlFor="pay-period" className="block text-sm font-medium text-slate-200">
              Pay Period
            </label>
            <input
              id="pay-period"
              type="month"
              value={payPeriod}
              onChange={(e) => setPayPeriod(e.target.value)}
              disabled={isExporting}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isExporting || !orgId}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            {isExporting ? 'Generating Export…' : `Export ${selectedOption.label}`}
          </button>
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

        {lastExportName && !errorMessage && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Downloaded {lastExportName}.</span>
          </div>
        )}
      </form>
    </section>
  )
}

export default PayrollExportPage
