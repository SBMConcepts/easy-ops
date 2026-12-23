import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import '../styles/loginpage.css'

const MARKETING_URL = (import.meta.env.VITE_MARKETING_URL || 'https://easyops.co.za')
  .trim()
  .replace(/\/+$/, '')
const DEFAULT_RETURN_TO = 'https://app.easyops.co.za/login'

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

  const redirectedRef = useRef(false)
  const mountedRef = useRef(true)

  const returnTo = sanitizeReturnTo(searchParams.get('returnTo'))
  const auth0OrgId = searchParams.get('organization') || undefined
  const invitation = searchParams.get('invitation') || undefined
  const connection = searchParams.get('connection') || undefined

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (isLoading || redirectedRef.current) return

    if (isAuthenticated) {
      redirectedRef.current = true
      navigate(returnTo, { replace: true })
      return
    }

    // Do not auto-redirect in a loop if Auth0 sent back an explicit OAuth error
    if (errorMessage) return

    redirectedRef.current = true
    void login({ returnTo, auth0OrgId, invitation, connection }).catch((err: unknown) => {
      redirectedRef.current = false
      if (!mountedRef.current) return
      console.error('[LoginPage] Auth0 sign-in redirect failed:', err)
      setErrorMessage(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to start sign-in. Please try again.'
      )
    })
  }, [
    auth0OrgId,
    connection,
    errorMessage,
    invitation,
    isAuthenticated,
    isLoading,
    login,
    navigate,
    returnTo,
  ])

  const handleRetry = () => {
    redirectedRef.current = true
    setErrorMessage(null)
    void login({ returnTo, auth0OrgId, invitation, connection }).catch((err: unknown) => {
      redirectedRef.current = false
      if (!mountedRef.current) return
      setErrorMessage(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to start sign-in. Please try again.'
      )
    })
  }

  return (
    <main className="login-page">
      <div className="login-content-column">
        <div className="login-card">
          <div className="login-card-content">
            {errorMessage ? (
              <>
                <div className="login-card-header">
                  <h1 className="login-flow-title">Sign-in error</h1>
                </div>
                <div role="alert" className="login-error">
                  {errorMessage}
                </div>
                <button type="button" onClick={handleRetry} className="login-button">
                  Try again
                </button>
                <div className="login-hint">
                  <a href={MARKETING_URL} className="login-link">
                    Back to EasyOps home
                  </a>
                </div>
              </>
            ) : (
              <div className="login-loading-state">
                <p className="login-flow-title">Redirecting to Auth0…</p>
                <p className="login-card-description">
                  Please wait while we securely take you to sign in.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

export default LoginPage
