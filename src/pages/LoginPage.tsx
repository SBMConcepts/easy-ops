import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

const MARKETING_URL = import.meta.env.VITE_MARKETING_URL || 'https://www.easyops.co.za'
const DEFAULT_RETURN_TO = '/app'

/**
 * Validates that returnTo is a safe relative URL path to prevent open redirects.
 */
function sanitizeReturnTo(urlParam: string | null): string {
  if (!urlParam) return DEFAULT_RETURN_TO
  if (urlParam.startsWith('/') && !urlParam.startsWith('//') && !urlParam.includes(':\\')) {
    return urlParam
  }
  return DEFAULT_RETURN_TO
}

export const LoginPage: React.FC = () => {
  const { login, isAuthenticated, isLoading } = useAuth()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const hasTriggeredLogin = useRef(false)

  const returnTo = sanitizeReturnTo(searchParams.get('returnTo'))
  const inviteToken = searchParams.get('invite') || undefined
  const orgId = searchParams.get('organization') || undefined

  useEffect(() => {
    if (isLoading) return

    if (isAuthenticated) {
      navigate(returnTo, { replace: true })
      return
    }

    if (!hasTriggeredLogin.current) {
      hasTriggeredLogin.current = true
      void login({
        auth0OrgId: orgId,
        invitation: inviteToken,
        returnTo,
      }).catch((err: unknown) => {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to start sign-in.')
      })
    }
  }, [isAuthenticated, isLoading, login, navigate, orgId, inviteToken, returnTo])

  if (errorMessage) {
    return (
      <div>
        <p>Authentication error: {errorMessage}</p>
        <button
          type="button"
          onClick={() => {
            setErrorMessage(null)
            hasTriggeredLogin.current = false
            void login({
              auth0OrgId: orgId,
              invitation: inviteToken,
              returnTo,
            }).catch((err: unknown) => {
              setErrorMessage(err instanceof Error ? err.message : 'Unable to start sign-in.')
            })
          }}
        >
          Try again
        </button>
        <a href={MARKETING_URL}>Back to EasyOps</a>
      </div>
    )
  }

  return (
    <div>
      <p>{inviteToken ? 'Validating invite and redirecting...' : 'Redirecting to sign in...'}</p>
    </div>
  )
}

export default LoginPage
