/* eslint-disable react-refresh/only-export-components */
import React, { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

const MARKETING_URL = import.meta.env.VITE_MARKETING_URL || 'https://easyops.co.za'
const DEFAULT_RETURN_TO = '/dashboard'

/**
 * Validates that returnTo is a safe relative URL path to prevent open redirects.
 */
export function sanitizeReturnTo(urlParam: string | null): string {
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

  useEffect(() => {
    if (isLoading) return

    if (isAuthenticated) {
      navigate(returnTo, { replace: true })
      return
    }

    if (!hasTriggeredLogin.current) {
      hasTriggeredLogin.current = true
      Promise.resolve(login({ returnTo })).catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Unable to start sign-in.'
        setErrorMessage(message)
      })
    }
  }, [isAuthenticated, isLoading, login, navigate, returnTo])

  if (errorMessage) {
    return (
      <div>
        <p>Authentication error: {errorMessage}</p>
        <button
          type="button"
          onClick={() => {
            setErrorMessage(null)
            hasTriggeredLogin.current = false
            Promise.resolve(login({ returnTo })).catch((err: unknown) => {
              const message = err instanceof Error ? err.message : 'Unable to start sign-in.'
              setErrorMessage(message)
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
      <p>Redirecting to sign in...</p>
    </div>
  )
}

export default LoginPage
