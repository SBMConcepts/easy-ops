import React, { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Auth0Provider, type AppState } from '@auth0/auth0-react'
import { LoginPage } from './pages/LoginPage'
import { DashboardLoader } from './pages/dashboard/DashboardLoader'
import { ProtectedRoute } from './components/ProtectedRoute'

const APP_HOST = 'app.easyops.co.za'
const APP_URL = (import.meta.env.VITE_APP_URL || `https://${APP_HOST}`).replace(/\/+$/, '')

function isAppHost(): boolean {
  if (typeof window === 'undefined') return true
  const { hostname } = window.location
  return hostname === APP_HOST || hostname === 'localhost' || hostname === '127.0.0.1'
}

interface OriginGuardProps {
  children: React.ReactNode
}

const OriginGuard: React.FC<OriginGuardProps> = ({ children }) => {
  const location = useLocation()
  const onAppHost = isAppHost()

  useEffect(() => {
    if (!onAppHost) {
      const targetUrl = `${APP_URL}${location.pathname}${location.search}${location.hash}`
      window.location.replace(targetUrl)
    }
  }, [onAppHost, location.pathname, location.search, location.hash])

  if (!onAppHost) {
    return (
      <div>
        <p>Redirecting to EasyOps Application...</p>
      </div>
    )
  }

  return <>{children}</>
}

interface AuthProviderWithRouterProps {
  children: React.ReactNode
}

const AuthProviderWithRouter: React.FC<AuthProviderWithRouterProps> = ({ children }) => {
  const navigate = useNavigate()
  const auth0Domain = import.meta.env.VITE_AUTH0_DOMAIN as string | undefined
  const auth0ClientId = import.meta.env.VITE_AUTH0_CLIENT_ID as string | undefined
  const auth0Audience = import.meta.env.VITE_AUTH0_AUDIENCE as string | undefined

  if (!auth0Domain || !auth0ClientId) {
    return <div>Missing Auth0 configuration.</div>
  }

  const onRedirectCallback = (appState?: AppState) => {
    navigate(appState?.returnTo || '/dashboard', { replace: true })
  }

  return (
    <Auth0Provider
      domain={auth0Domain}
      clientId={auth0ClientId}
      onRedirectCallback={onRedirectCallback}
      authorizationParams={{
        redirect_uri: `${window.location.origin}/dashboard`,
        ...(auth0Audience ? { audience: auth0Audience } : {}),
      }}
    >
      {children}
    </Auth0Provider>
  )
}

function AppRoutes(): React.ReactElement {
  return (
    <OriginGuard>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardLoader />
            </ProtectedRoute>
          }
        />
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </OriginGuard>
  )
}

export function App(): React.ReactElement {
  return (
    <BrowserRouter>
      <AuthProviderWithRouter>
        <AppRoutes />
      </AuthProviderWithRouter>
    </BrowserRouter>
  )
}

export default App
