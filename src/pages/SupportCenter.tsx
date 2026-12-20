/* eslint-disable react-hooks/set-state-in-effect */
import React, { useCallback, useEffect, useState } from 'react'
import { LifeBuoy, Send, AlertCircle, CheckCircle2, Loader2, RefreshCw } from 'lucide-react'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'

export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent'
export type TicketCategory = 'billing' | 'compliance' | 'geofence' | 'integrations' | 'other'

export interface SupportTicket {
  id: string
  subject: string
  category: TicketCategory | string
  priority: TicketPriority | string
  status: 'open' | 'in_progress' | 'resolved' | string
  created_at?: string
}

export const SupportCenterPage: React.FC = () => {
  const { organization, isAuthenticated } = useAuth()
  const orgId = organization?.auth0_org_id ?? null
  const { apiFetch } = useOrgApi({ orgId })

  const [ticketSubject, setTicketSubject] = useState('')
  const [category, setCategory] = useState<TicketCategory>('geofence')
  const [priority, setPriority] = useState<TicketPriority>('normal')
  const [description, setDescription] = useState('')

  const [tickets, setTickets] = useState<SupportTicket[]>([])
  const [isLoadingTickets, setIsLoadingTickets] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)

  const loadTickets = useCallback(async () => {
    if (!isAuthenticated || !orgId) return

    setIsLoadingTickets(true)
    setErrorMessage(null)
    try {
      const response = await apiFetch('/api/support/tickets', {
        method: 'GET',
        cache: 'no-store',
      })

      if (!response.ok) {
        if (response.status === 404) {
          setTickets([])
          return
        }
        let message = `Unable to load support tickets (${response.status}).`
        try {
          const payload = (await response.json()) as { error?: string; message?: string }
          message = payload.error || payload.message || message
        } catch {
          // Non-JSON error response
        }
        throw new Error(message)
      }

      const payload = (await response.json()) as SupportTicket[] | { tickets?: SupportTicket[] }
      setTickets(Array.isArray(payload) ? payload : (payload.tickets ?? []))
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load support tickets.')
    } finally {
      setIsLoadingTickets(false)
    }
  }, [apiFetch, isAuthenticated, orgId])

  useEffect(() => {
    void loadTickets()
  }, [loadTickets])

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)
    setStatusMessage(null)

    if (!isAuthenticated || !orgId) {
      setErrorMessage('Sign in with an active organization before submitting a ticket.')
      return
    }

    const trimmedSubject = ticketSubject.trim()
    const trimmedDescription = description.trim()
    if (trimmedSubject.length < 3) {
      setErrorMessage('Enter a ticket subject (at least 3 characters).')
      return
    }
    if (trimmedDescription.length < 10) {
      setErrorMessage('Include a short description (at least 10 characters).')
      return
    }

    setIsSubmitting(true)
    try {
      const response = await apiFetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: trimmedSubject,
          category,
          priority,
          description: trimmedDescription,
        }),
      })

      const payload = (await response.json().catch(() => ({}))) as {
        error?: string
        message?: string
        ticket?: SupportTicket
      }

      if (!response.ok) {
        throw new Error(
          payload.error || payload.message || `Ticket submission failed (${response.status}).`
        )
      }

      setTicketSubject('')
      setDescription('')
      setPriority('normal')
      setStatusMessage(`Support ticket "${trimmedSubject}" submitted.`)

      if (payload.ticket) {
        setTickets((prev) => [payload.ticket!, ...prev])
      } else {
        await loadTickets()
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to submit support ticket.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="space-y-6 text-slate-100">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-emerald-400">
            <LifeBuoy className="h-3.5 w-3.5" />
            Workspace Helpdesk
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Support Center</h1>
          <p className="text-sm text-slate-400">
            Raise billing, geofence, or integration requests for{' '}
            <span className="text-slate-200">{organization?.name ?? 'your organization'}</span>.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadTickets()}
          disabled={isLoadingTickets}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-600 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${isLoadingTickets ? 'animate-spin' : ''}`} />
          Refresh Tickets
        </button>
      </header>

      <form
        onSubmit={(e) => void handleSubmitTicket(e)}
        className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2 space-y-1.5">
            <label htmlFor="ticket-subject" className="block text-sm font-medium text-slate-200">
              Subject
            </label>
            <input
              id="ticket-subject"
              type="text"
              required
              value={ticketSubject}
              onChange={(e) => setTicketSubject(e.target.value)}
              placeholder="e.g. Geofence radius drift at Pretoria Hub"
              disabled={isSubmitting}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <label htmlFor="ticket-category" className="block text-sm font-medium text-slate-200">
                Category
              </label>
              <select
                id="ticket-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                disabled={isSubmitting}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2.5 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
              >
                <option value="geofence">Geofence</option>
                <option value="billing">Billing</option>
                <option value="compliance">Compliance</option>
                <option value="integrations">Integrations</option>
                <option value="other">Other</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ticket-priority" className="block text-sm font-medium text-slate-200">
                Priority
              </label>
              <select
                id="ticket-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
                disabled={isSubmitting}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2.5 text-sm text-slate-100 focus:border-emerald-400 focus:outline-none"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ticket-description" className="block text-sm font-medium text-slate-200">
            Details
          </label>
          <textarea
            id="ticket-description"
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Include affected site IDs, timestamps, or error codes…"
            disabled={isSubmitting}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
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
          disabled={isSubmitting || !orgId}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          {isSubmitting ? 'Submitting Ticket…' : 'Submit Ticket'}
        </button>
      </form>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden">
        <div className="border-b border-slate-800 px-5 py-3.5 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">Organization Tickets</h2>
          <span className="text-xs text-slate-400">{tickets.length} total</span>
        </div>

        {isLoadingTickets ? (
          <div className="flex items-center gap-2.5 p-6 text-sm text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            Loading support tickets…
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-6 text-sm text-slate-400">
            No support tickets recorded for this organization yet.
          </div>
        ) : (
          <ul className="divide-y divide-slate-800">
            {tickets.map((ticket) => (
              <li
                key={ticket.id}
                className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-slate-100">{ticket.subject}</p>
                  <p className="text-xs text-slate-400 capitalize">
                    {ticket.category} · {ticket.priority} priority
                  </p>
                </div>
                <span className="inline-flex items-center self-start rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-medium capitalize text-slate-200 sm:self-center">
                  {String(ticket.status).replace('_', ' ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}

export default SupportCenterPage
