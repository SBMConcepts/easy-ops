import { lazy, Suspense, useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import RouteSeo from './components/RouteSeo'
import { Toaster as Sonner } from './components/ui/sonner'
import { TooltipProvider } from './components/ui/tooltip'
import AppLayout from './components/AppLayout'
import ProtectedRoute from './components/ProtectedRoute'
import { useAuth, AuthProvider } from './contexts/AuthContext'
import { DatabaseProvider } from './contexts/DatabaseContext'

const APP_ORIGIN = import.meta.env.VITE_APP_URL ?? 'https://app.easyops.co.za'
const MARKETING_ORIGIN = import.meta.env.VITE_MARKETING_URL ?? 'https://www.easyops.co.za'
const isAppHost = () => window.location.hostname === new URL(APP_ORIGIN).hostname

const ExternalRedirect = ({ to }: { to: string }) => {
  useEffect(() => {
    window.location.replace(to)
  }, [to])
  return <DashboardLoader />
}

const ToApp = () => {
  const { pathname, search, hash } = useLocation()
  return <ExternalRedirect to={`${APP_ORIGIN}${pathname}${search}${hash}`} />
}

const ToMarketing = () => {
  const { pathname, search, hash } = useLocation()
  return <ExternalRedirect to={`${MARKETING_ORIGIN}${pathname}${search}${hash}`} />
}

const CheckIn = lazy(() => import('./pages/CheckIn'))
const Compliance = lazy(() => import('./pages/Compliance'))
const EmployeeManagement = lazy(() => import('./pages/EmployeeManagement'))
const LabourForecasting = lazy(() => import('./pages/LabourForecasting'))
const PayrollExport = lazy(() => import('./pages/PayrollExport'))
const SupportCenter = lazy(() => import('./pages/SupportCenter'))
const SafetyOps = lazy(() => import('./pages/SafetyOps'))
const SchoolFleet = lazy(() => import('./pages/SchoolFleet'))
const EducationConnect = lazy(() => import('./pages/EducationConnect'))
const GetStarted = lazy(() => import('./pages/GetStarted'))
const Index = lazy(() => import('./pages/Index'))
const Register = lazy(() => import('./pages/Register'))
const LiveAttendance = lazy(() => import('./pages/LiveAttendance'))
const Login = lazy(() => import('./pages/LoginPage'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Onboarding = lazy(() => import('./pages/Onboarding'))
const Reports = lazy(() => import('./pages/Reports'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const InviteAccept = lazy(() => import('./pages/InviteAccept'))
const ContactUs = lazy(() => import('./pages/ContactUs'))
const Careers = lazy(() => import('./pages/Careers'))
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'))
const TermsOfService = lazy(() => import('./pages/TermsOfService'))
const TermsAndConditions = lazy(() => import('./pages/TermsAndConditions'))
const TermsOfUse = lazy(() => import('./pages/TermsOfUse'))
const Disclaimer = lazy(() => import('./pages/Disclaimer'))
const Support = lazy(() => import('./pages/Support'))
const BecomePartner = lazy(() => import('./pages/BecomePartner'))
const Schools = lazy(() => import('./pages/Schools'))
const SettingsLayout = lazy(() => import('./layouts/SettingsLayout'))
const SitesAndDepartments = lazy(() => import('./pages/SitesAndDepartments'))
const DashboardRouter = lazy(() => import('./pages/dashboard/DashboardRouter'))
const DashboardLoader = lazy(() =>
  import('./pages/dashboard/DashboardLoader').then((module) => ({
    default: module.DashboardLoader,
  }))
)
const SettingsProfile = lazy(() => import('./pages/settings/SettingsProfile'))
const SettingsAttendance = lazy(() => import('./pages/settings/SettingsAttendance'))
const SettingsSecurity = lazy(() => import('./pages/settings/SettingsSecurity'))
const WorkspaceGeneral = lazy(() => import('./pages/workspace/General'))
const WorkspaceBilling = lazy(() => import('./pages/workspace/Billing'))
const WorkspaceMembers = lazy(() => import('./pages/workspace/Members'))

const queryClient = new QueryClient()

const NavigateToInvite = () => {
  const { token } = useParams()
  return <Navigate to={`/accept-invite/${encodeURIComponent(token ?? '')}`} replace />
}

const RedirectToLogin = () => {
  const { pathname, search } = useLocation()
  const target = `${pathname}${search}`
  const safeReturnTo = target.startsWith('/') && !target.startsWith('//') ? target : '/app'
  const params = new URLSearchParams({ returnTo: safeReturnTo })
  return <Navigate to={`/login?${params.toString()}`} replace />
}

const AppHostRoutes = () => (
  <Suspense fallback={<DashboardLoader />}>
    <Routes>
      <Route index element={<Navigate to="/app" replace />} />
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/accept-invite/:token" element={<InviteAccept />} />
      <Route path="/invite/:token" element={<NavigateToInvite />} />
      <Route path="/error" element={<NotFound />} />
      <Route path="*" element={<ToMarketing />} />
    </Routes>
  </Suspense>
)

const MarketingRoutes = () => (
  <Suspense fallback={<DashboardLoader />}>
    <Routes>
      <Route path="/" element={<Index />} />
      <Route path="/home" element={<Index />} />
      <Route path="/get-started" element={<GetStarted />} />
      <Route path="/register" element={<Register />} />
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/accept-invite/:token" element={<InviteAccept />} />
      <Route path="/invite/:token" element={<NavigateToInvite />} />
      <Route path="/contact" element={<ContactUs />} />
      <Route path="/careers" element={<Careers />} />
      <Route path="/privacy" element={<PrivacyPolicy />} />
      <Route path="/terms" element={<TermsOfService />} />
      <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
      <Route path="/terms-of-use" element={<TermsOfUse />} />
      <Route path="/disclaimer" element={<Disclaimer />} />
      <Route path="/support" element={<Support />} />
      <Route path="/schools" element={<Schools />} />
      <Route path="/partner" element={<BecomePartner />} />
      <Route path="/error" element={<NotFound />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  </Suspense>
)

const WorkspaceShell = () => {
  const { isAuthenticated, isLoading, user, organization } = useAuth()

  if (isLoading) {
    return <DashboardLoader />
  }

  if (!isAuthenticated || !user || !organization) {
    return <RedirectToLogin />
  }

  return (
    <Suspense fallback={<DashboardLoader />}>
      <Routes>
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardRouter />} />
          <Route
            path="check-in"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager', 'member']}>
                <CheckIn />
              </ProtectedRoute>
            }
          />
          <Route
            path="onboarding"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin']}>
                <Onboarding />
              </ProtectedRoute>
            }
          />
          <Route path="reports" element={<Reports />} />
          <Route
            path="employees-management"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager']}>
                <EmployeeManagement />
              </ProtectedRoute>
            }
          />
          <Route
            path="live-attendance"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager']}>
                <LiveAttendance />
              </ProtectedRoute>
            }
          />
          <Route
            path="compliance"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager']}>
                <Compliance />
              </ProtectedRoute>
            }
          />
          <Route
            path="forecasting"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager']}>
                <LabourForecasting />
              </ProtectedRoute>
            }
          />
          <Route
            path="sites"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager', 'member']}>
                <SitesAndDepartments />
              </ProtectedRoute>
            }
          />
          <Route
            path="payroll"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager']}>
                <PayrollExport />
              </ProtectedRoute>
            }
          />
          <Route
            path="support-center"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager', 'member']}>
                <SupportCenter />
              </ProtectedRoute>
            }
          />
          <Route
            path="safety"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager', 'member']}>
                <SafetyOps />
              </ProtectedRoute>
            }
          />
          <Route
            path="school-fleet"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager', 'member']}>
                <SchoolFleet />
              </ProtectedRoute>
            }
          />
          <Route
            path="education-connect"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager']}>
                <EducationConnect />
              </ProtectedRoute>
            }
          />
          <Route
            path="workspace/general"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin']}>
                <WorkspaceGeneral />
              </ProtectedRoute>
            }
          />
          <Route
            path="workspace/billing"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin']}>
                <WorkspaceBilling />
              </ProtectedRoute>
            }
          />
          <Route
            path="workspace/members"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager']}>
                <WorkspaceMembers />
              </ProtectedRoute>
            }
          />
          <Route
            path="settings"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin', 'manager', 'member']}>
                <SettingsLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="profile" replace />} />
            <Route path="profile" element={<SettingsProfile />} />
            <Route path="attendance" element={<SettingsAttendance />} />
            <Route path="security" element={<SettingsSecurity />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <DatabaseProvider>
        <TooltipProvider>
          <Sonner />
          <BrowserRouter>
            <RouteSeo />
            <Routes>
              <Route path="/app/*" element={isAppHost() ? <WorkspaceShell /> : <ToApp />} />
              <Route path="/*" element={isAppHost() ? <AppHostRoutes /> : <MarketingRoutes />} />
            </Routes>
          </BrowserRouter>
        </TooltipProvider>
      </DatabaseProvider>
    </AuthProvider>
  </QueryClientProvider>
)

export default App
