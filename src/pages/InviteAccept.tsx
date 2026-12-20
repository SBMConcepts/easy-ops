/* eslint-disable react-hooks/set-state-in-effect */
import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, AlertCircle, Loader2, ArrowRight } from 'lucide-react'
import { useOrgApi } from '../hooks/useOrgApi'
import { useAuth } from '../contexts/AuthContext'

interface InvitationValidationResponse {
  valid?: boolean
  status?: 'valid' | 'invalid' | 'expired' | 'accepted'
  organization_name?: string
  role?: string
  email?: string
}

interface InvitationAcceptResponse {
  accepted?: boolean
  org_id?: string
  message?: string
}

export const InviteAcceptPage: React.FC = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { apiFetch } = useOrgApi()
  const { isAuthenticated, isLoading: isAuthLoading, refreshSession } = useAuth()

  const token = searchParams.get('token')?.trim() ?? ''

  const [status, setStatus] = useState<'loading' | 'valid' | 'invalid' | 'accepting' | 'accepted'>(
    'loading'
  )
  const [inviteMeta, setInviteMeta] = useState<InvitationValidationResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setStatus('invalid')
      return
    }

    let active = true
    setStatus('loading')
    setErrorMessage(null)

    const validateToken = async () => {
      try {
        const response = await apiFetch(
          `/api/invitations/validate?token=${encodeURIComponent(token)}`,
          { method: 'GET', cache: 'no-store' }
        )

        if (!response.ok) {
          if (active) setStatus('invalid')
          return
        }

        const data = (await response.json()) as InvitationValidationResponse
        if (!active) return

        const isValid = data.valid === true || data.status === 'valid'
        if (isValid) {
          setInviteMeta(data)
          setStatus('valid')
        } else {
          setStatus('invalid')
        }
      } catch {
        if (active) setStatus('invalid')
      }
    }

    void validateToken()
    return () => {
      active = false
    }
  }, [token, apiFetch])

  const handleAccept = async () => {
    if (!token) return

    const currentPath = `/accept-invite?token=${encodeURIComponent(token)}`
    if (!isAuthenticated) {
      navigate(`/login?returnTo=${encodeURIComponent(currentPath)}`, { replace: true })
      return
    }

    setStatus('accepting')
    setErrorMessage(null)

    try {
      const response = await apiFetch('/api/invitations/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })

      const payload = (await response.json().catch(() => ({}))) as InvitationAcceptResponse & {
        error?: string
      }

      if (!response.ok) {
        throw new Error(payload.error || 'Unable to accept this invitation.')
      }

      await refreshSession()
      setStatus('accepted')
      navigate('/app', { replace: true })
    } catch (err: unknown) {
      setStatus('valid')
      setErrorMessage(err instanceof Error ? err.message : 'Unable to accept this invitation.')
    }
  }

  if (status === 'loading' || isAuthLoading) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
          <p className="text-sm text-slate-300">Validating workspace invitation token…</p>
        </div>
      </main>
    )
  }

  if (status === 'invalid') {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center space-y-4">
          <AlertCircle className="mx-auto h-10 w-10 text-red-400" />
          <h1 className="text-xl font-semibold">Invalid or Expired Invitation</h1>
          <p className="text-sm text-slate-400">
            This invitation link is no longer valid. Please ask your administrator to send a new
            invite.
          </p>
          <button
            type="button"
            onClick={() => navigate('/login', { replace: true })}
            className="w-full rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            Go to Sign In
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 space-y-6">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-8 w-8 text-emerald-400 shrink-0" />
          <div>
            <h1 className="text-xl font-semibold">Invitation Verified</h1>
            <p className="text-sm text-slate-400">
              Join{' '}
              <span className="text-slate-200 font-medium">
                {inviteMeta?.organization_name ?? 'an EasyOps workforce organisation'}
              </span>
              {inviteMeta?.role ? ` as ${inviteMeta.role}` : ''}.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
          >
            {errorMessage}
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleAccept()}
          disabled={status === 'accepting'}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
        >
          {status === 'accepting' ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Joining Organisation…
            </>
          ) : isAuthenticated ? (
            <>
              Accept Invitation &amp; Open App
              <ArrowRight className="h-4 w-4" />
            </>
          ) : (
            <>
              Sign In to Accept Invitation
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
    </main>
  )
}

export default InviteAcceptPage
