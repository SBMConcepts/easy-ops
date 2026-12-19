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

export function App(): React.ReactElement {
  return (
    <BrowserRouter>
      <AuthProvider>
        <OriginGuard>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/app"
              element={
                <ProtectedRoute>
                  <DashboardRouter />
                </ProtectedRoute>
              }
            />
            {/* Mount /app/onboarding and your remaining /app/* & public routes here */}
            <Route path="/dashboard" element={<Navigate to="/app" replace />} />
            <Route path="/" element={<Navigate to="/app" replace />} />
            <Route path="*" element={<Navigate to="/app" replace />} />
          </Routes>
        </OriginGuard>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
