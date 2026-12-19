import React, { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Auth0Provider } from '@auth0/auth0-react'
import { LoginPage } from './pages/LoginPage'
import DashboardRouter from './pages/dashboard/DashboardRouter'
import ProtectedRoute from './components/ProtectedRoute'
import { AuthProvider } from './contexts/AuthContext'

const APP_HOST = 'app.easyops.co.za'
const MARKETING_URL = import.meta.env.VITE_MARKETING_URL || 'https://easyops.co.za'
const APP_URL = import.meta.env.VITE_APP_URL || 'https://app.easyops.co.za'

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

  useEffect(() => {
    if (!isAppHost()) {
      const targetUrl = `${APP_URL}${location.pathname}${location.search}${location.hash}`
      window.location.replace(targetUrl)
    }
  }, [location])

  if (!isAppHost()) {
    return (
      <div>
        <p>Redirecting to EasyOps Application Portal...</p>
        <a href={MARKETING_URL}>Back to EasyOps</a>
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
      <AuthProvider>
        <BrowserRouter>
          <OriginGuard>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/dashboard/*"
                element={
                  <ProtectedRoute>
                    <DashboardRouter />
                  </ProtectedRoute>
                }
              />
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </OriginGuard>
        </BrowserRouter>
      </AuthProvider>
    </Auth0Provider>
  )
}

export default App
