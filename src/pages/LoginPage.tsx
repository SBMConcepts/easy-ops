import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import '../styles/loginpage.css'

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
    <main className="login-page">
      <div className="login-content-column">
        <div className="login-card">
          <div className="login-card-content">
            <div className="login-card-header">
              <p className="login-selected-plan-name">EasyOps Workspace</p>
              <h1 className="login-flow-title">Sign in to continue</h1>
              <p className="login-card-description">
                Use your Auth0 workspace account to manage sites, shifts, and attendance.
              </p>
            </div>

            {errorMessage && (
              <div role="alert" className="login-error">
                {errorMessage}
              </div>
            )}

            <button
              type="button"
              onClick={handleLogin}
              disabled={isLoading || isSubmitting}
              className="login-button"
            >
              {isLoading || isSubmitting ? 'Redirecting to Auth0…' : 'Continue with Auth0'}
            </button>

            <div className="login-hint">
              <a href={MARKETING_URL} className="login-link">
                Back to EasyOps home
              </a>
              <p className="login-footer-text">Destination: {returnTo}</p>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}

export default LoginPage
