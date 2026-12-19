/* eslint-disable react-hooks/set-state-in-effect */
import React, { useEffect, useRef, useState } from 'react'
import { useAuth0 } from '@auth0/auth0-react'
import { useNavigate, useSearchParams } from 'react-router-dom'

const MARKETING_URL = import.meta.env.VITE_MARKETING_URL || 'https://easyops.co.za'
const APP_URL = import.meta.env.VITE_APP_URL || 'https://app.easyops.co.za'

/**
 * Validates returnTo to enforce relative paths and block open-redirect attacks.
 */
function sanitizeReturnTo(urlParam: string | null): string {
  if (!urlParam) return '/workspace'
  // Allow relative paths starting with / (excluding protocol-relative // or Windows paths)
  if (urlParam.startsWith('/') && !urlParam.startsWith('//') && !urlParam.includes(':\\')) {
    return urlParam
  }
  return '/workspace'
}

export const LoginPage: React.FC = () => {
  const { loginWithRedirect, isAuthenticated, isLoading, error } = useAuth0()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [inviteStatus, setInviteStatus] = useState<string | null>(null)
  const hasTriggeredLogin = useRef(false)

  const returnTo = sanitizeReturnTo(searchParams.get('returnTo'))

  useEffect(() => {
    const inviteToken = searchParams.get('invite')
    if (inviteToken) {
      setInviteStatus('Validating invite...')
    }
  }, [searchParams])

  useEffect(() => {
    if (isLoading) return

    if (isAuthenticated) {
      navigate(returnTo, { replace: true })
      return
    }

    if (!hasTriggeredLogin.current) {
      hasTriggeredLogin.current = true
      void loginWithRedirect({
        appState: { returnTo },
      })
    }
  }, [isAuthenticated, isLoading, loginWithRedirect, navigate, returnTo])

  if (error) {
    return (
      <div>
        <p>Authentication error: {error.message}</p>
        <button
          type="button"
          onClick={() => {
            hasTriggeredLogin.current = false
            void loginWithRedirect({ appState: { returnTo } })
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
      <p>{inviteStatus || 'Redirecting to sign in...'}</p>
      <p>App URL: {APP_URL}</p>
    </div>
  )
}

export default LoginPage
