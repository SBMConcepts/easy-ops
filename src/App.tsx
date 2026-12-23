import React, { useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import { DatabaseProvider } from './contexts/DatabaseContext'
import ProtectedRoute from './components/ProtectedRoute'

// Public Marketing & Feature Pages
import IndexPage from './pages/Index'
import SchoolsPage from './pages/Schools'
import SchoolFleetPage from './pages/SchoolFleet'
import EducationConnectPage from './pages/EducationConnect'
import ContactUsPage from './pages/ContactUs'
import CareersPage from './pages/Careers'
import SupportPage from './pages/Support'
import NotFound from './pages/NotFound'

// Public Auth & Onboarding Pages
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/Register'
import OnboardingPage from './pages/Onboarding'
import InviteAcceptPage from './pages/InviteAccept'

// Authenticated Dashboard Router
import DashboardRouter from './pages/dashboard/DashboardRouter'
import PrivacyPolicy from './pages/PrivacyPolicy'
import TermsAndConditions from './pages/TermsAndConditions'
import TermsOfService from './pages/TermsOfService'
import TermsOfUse from './pages/TermsOfUse'
import Disclaimer from './pages/Disclaimer'
import BecomePartner from './pages/BecomePartner'

interface RouteErrorBoundaryProps {
  resetKey: string
  children: React.ReactNode
}

interface RouteErrorBoundaryState {
  hasError: boolean
}

class RouteErrorBoundary extends React.Component<RouteErrorBoundaryProps, RouteErrorBoundaryState> {
  state: RouteErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): RouteErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Send to your error tracker (e.g., Sentry) here if configured
    console.error('Route render error:', error, info.componentStack)
  }

  componentDidUpdate(prevProps: RouteErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false })
    }
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return <NotFound />
    }
    return this.props.children
  }
}

const APP_HOST = 'app.easyops.co.za'
const RAW_APP_URL = (import.meta.env.VITE_APP_URL || `https://${APP_HOST}`)
  .trim()
  .replace(/\/+$/, '')

function resolveAppOrigin(): { host: string; baseUrl: string } {
  try {
    const parsed = new URL(RAW_APP_URL)
    return {
      host: parsed.hostname,
      baseUrl: parsed.origin,
    }
  } catch {
    return {
      host: APP_HOST,
      baseUrl: `https://${APP_HOST}`,
    }
  }
}

const APP_ORIGIN = resolveAppOrigin()

function isAppHost(): boolean {
  if (typeof window === 'undefined') return true
  const { hostname } = window.location
  return (
    hostname === APP_ORIGIN.host ||
    hostname === APP_HOST ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1'
  )
}

interface OriginGuardProps {
  children: React.ReactNode
}

/**
 * Origin Guard: Redirects app route attempts (/app/*, /workspace/*) on marketing origins
 * over to app.easyops.co.za using full window replacement.
 */
const OriginGuard: React.FC<OriginGuardProps> = ({ children }) => {
  const location = useLocation()
  const isAppRoute =
    location.pathname.startsWith('/app') || location.pathname.startsWith('/workspace')

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!isAppRoute || isAppHost()) return

    const targetUrl = `${APP_ORIGIN.baseUrl}${location.pathname}${location.search}`
    if (window.location.href !== targetUrl) {
      window.location.replace(targetUrl)
    }
  }, [isAppRoute, location.pathname, location.search])

  if (isAppRoute && !isAppHost()) {
    return null
  }

  return (
    <RouteErrorBoundary resetKey={`${location.pathname}${location.search}`}>
      {children}
    </RouteErrorBoundary>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <DatabaseProvider>
        <BrowserRouter>
          <OriginGuard>
            <Routes>
              {/* Marketing & Feature Pages */}
              <Route path="/" element={<IndexPage />} />
              <Route path="/schools" element={<SchoolsPage />} />
              <Route path="/school-fleet" element={<SchoolFleetPage />} />
              <Route path="/education-connect" element={<EducationConnectPage />} />
              <Route path="/contactus" element={<ContactUsPage />} />
              <Route path="/careers" element={<CareersPage />} />
              <Route path="/support" element={<SupportPage />} />
              <Route path="/privacy-policy" element={<PrivacyPolicy />} />
              <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
              <Route path="/terms-of-services" element={<TermsOfService />} />
              <Route path="/terms-of-use" element={<TermsOfUse />} />
              <Route path="/disclaimer" element={<Disclaimer />} />
              <Route path="/become-a-partner" element={<BecomePartner />} />
              {/* Public Auth & Onboarding */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route path="/accept-invite" element={<InviteAcceptPage />} />
              {/* Protected Workspace & Dashboard */}
              <Route
                path="/app/*"
                element={
                  <ProtectedRoute>
                    <DashboardRouter />
                  </ProtectedRoute>
                }
              />
              <Route path="/workspace/*" element={<Navigate to="/app" replace />} />
              {/* Fallback */}
              <Route path="*" element={<NotFound />} />{' '}
            </Routes>
          </OriginGuard>
        </BrowserRouter>
      </DatabaseProvider>
    </AuthProvider>
  )
}
