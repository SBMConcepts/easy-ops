import React, { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Auth0Provider } from '@auth0/auth0-react'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { ProtectedRoute } from './components/ProtectedRoute'

const APP_HOST = 'app.easyops.co.za'
const APP_URL = import.meta.env.VITE_APP_URL || `https://${APP_HOST}`

function isAppHost(): boolean {
  if (typeof window === 'undefined') return true
  const hostname = window.location.hostname
  return hostname === APP_HOST || hostname === 'localhost' || hostname === '127.0.0.1'
}

interface OriginGuardProps {
  children: React.ReactNode
}

const OriginGuard: React.FC<OriginGuardProps> = ({ children }) => {
  const location = useLocation()

  useEffect(() => {
    if (!isAppHost()) {
      const targetUrl = `${APP_URL}${location.pathname}${location.search}`
      window.location.replace(targetUrl)
    }
  }, [location])

  if (!isAppHost()) {
    return (
      <div>
        <p>Redirecting to EasyOps Application...</p>
      </div>
    )
  }

  return <>{children}</>
}

export function App(): React.ReactElement {
  const auth0Domain = import.meta.env.VITE_AUTH0_DOMAIN as string
  const auth0ClientId = import.meta.env.VITE_AUTH0_CLIENT_ID as string
  const auth0Audience = import.meta.env.VITE_AUTH0_AUDIENCE as string

  return (
    <Auth0Provider
      domain={auth0Domain}
      clientId={auth0ClientId}
      authorizationParams={{
        redirect_uri: window.location.origin,
        audience: auth0Audience,
      }}
    >
      <BrowserRouter>
        <OriginGuard>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </OriginGuard>
      </BrowserRouter>
    </Auth0Provider>
  )
}

export default App
