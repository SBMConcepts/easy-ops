import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

const MARKETING_URL = (import.meta.env.VITE_MARKETING_URL || 'https://easyops.co.za')
  .trim()
  .replace(/\/+$/, '')
const DEFAULT_RETURN_TO = '/app'

/**
 * Validates that returnTo is a safe same-origin relative path to prevent open redirects.
 */
function sanitizeReturnTo(urlParam: string | null): string {
  if (!urlParam) return DEFAULT_RETURN_TO

  const trimmed = urlParam.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return DEFAULT_RETURN_TO
  }

  try {
    const baseOrigin =
      typeof window !== 'undefined' ? window.location.origin : 'https://app.easyops.co.za'
    const parsed = new URL(trimmed, baseOrigin)
    if (parsed.origin !== baseOrigin) {
      return DEFAULT_RETURN_TO
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || DEFAULT_RETURN_TO
  } catch {
    return DEFAULT_RETURN_TO
  }
}

export const LoginPage: React.FC = () => {
  const { login, isAuthenticated, isLoading } = useAuth()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    const oauthError = searchParams.get('error_description') || searchParams.get('error')
    return oauthError ? decodeURIComponent(oauthError) : null
  })
  const [isSubmitting, setIsSubmitting] = useState(false)

  const redirectedRef = useRef(false)
  const inFlightRef = useRef(false)
  const mountedRef = useRef(true)

  const returnTo = sanitizeReturnTo(searchParams.get('returnTo'))

  useEffect(() => {
    mountedRef.current = true

    const resetSubmitting = () => {
      inFlightRef.current = false
      if (mountedRef.current) {
        setIsSubmitting(false)
      }
    }

    window.addEventListener('pageshow', resetSubmitting)
    return () => {
      mountedRef.current = false
      window.removeEventListener('pageshow', resetSubmitting)
    }
  }, [])

  useEffect(() => {
    if (isLoading || !isAuthenticated || redirectedRef.current) return
    redirectedRef.current = true
    navigate(returnTo, { replace: true })
  }, [isAuthenticated, isLoading, navigate, returnTo])

  const handleLogin = async () => {
    if (inFlightRef.current || isLoading) return

    inFlightRef.current = true
    setErrorMessage(null)
    setIsSubmitting(true)

    try {
      await login({ returnTo })
    } catch (err: unknown) {
      inFlightRef.current = false
      if (!mountedRef.current) return

      console.error('[LoginPage] Auth0 sign-in failed:', err)
      setIsSubmitting(false)
      setErrorMessage(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to start sign-in. Please try again.'
      )
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-100 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-xl space-y-6">
        <div className="space-y-2 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            EasyOps Workspace
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">Sign in to continue</h1>
          <p className="text-sm text-slate-400">
            Use your Auth0 workspace account to manage sites, shifts, and attendance.
          </p>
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
          onClick={handleLogin}
          disabled={isLoading || isSubmitting}
          className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-medium text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading || isSubmitting ? 'Redirecting to Auth0…' : 'Continue with Auth0'}
        </button>

        <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800">
          <a href={MARKETING_URL} className="hover:text-slate-200 transition">
            Back to EasyOps home
          </a>
          <span>Destination: {returnTo}</span>
        </div>
      </div>
    </main>
  )
}

export default LoginPage
