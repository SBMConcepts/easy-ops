import React, { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { LoginPage } from './pages/LoginPage'
import DashboardRouter from './pages/dashboard/DashboardRouter'
import ProtectedRoute from './components/ProtectedRoute'
import { AuthProvider } from './contexts/AuthContext'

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

/**
 * Ensures application routes only execute on app.easyops.co.za.
 * Cross-origin attempts are replaced via window.location.replace().
 */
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
      </div>
    )
  }

  return <>{children}</>
}

export function App(): React.ReactElement {
  return (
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
            {/* Legacy aliases so old links & returnTo defaults land on /dashboard */}
            <Route path="/app/*" element={<Navigate to="/dashboard" replace />} />
            <Route path="/workspace/*" element={<Navigate to="/dashboard" replace />} />
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </OriginGuard>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App
