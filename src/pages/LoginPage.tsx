import { useEffect, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'
import { LogIn, Loader2, Mail, Smartphone, Sparkles, UserPlus } from 'lucide-react'
import BrandFull from '../assets/EasyOps Brand Logo and Name.png'
import '../styles/loginpage.css'
import TopNavBar from '@/components/TopNavBar'

/**
 * Marketing pages (/register, /get-started) are served from the Vercel site,
 * not from the app origin. Keep this in sync with VITE_MARKETING_URL.
 */
const MARKETING_ORIGIN = import.meta.env.VITE_APP_URL ?? 'https://www.easyops.co.za'

/**
 * Only allow same-origin, absolute-path redirects. Blocks `//evil.com`,
 * `https://evil.com` and anything else that would leave the app.
 */
const safeReturnTo = (raw: string | null): string =>
  raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/app'

const LoginPage = () => {
  const { login, isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const invitation = searchParams.get('invitation')
  const orgId = searchParams.get('organization') // Auth0 sends the org ID as 'organization' in the query params
  const returnTo = safeReturnTo(searchParams.get('returnTo'))

  // Escalate to the originally requested route (or the dashboard) once a session exists.
  useEffect(() => {
    if (!isLoading && isAuthenticated) navigate(returnTo, { replace: true })
  }, [isAuthenticated, isLoading, navigate, returnTo])

  // Catch inbound Auth0 invitation links and pass them natively into the Context provider.
  // The ref stops a re-render (or an unstable `login` identity) from firing login() twice.
  const invitationHandled = useRef(false)
  useEffect(() => {
    if (!invitation || invitationHandled.current) return
    invitationHandled.current = true
    login({ auth0OrgId: orgId ?? undefined, invitation })
  }, [invitation, orgId, login])

  if (isLoading || invitation) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/20">
        <div className="text-center space-y-4">
          <Loader2 size={36} className="animate-spin mx-auto text-primary" />
          <p className="text-muted-foreground font-medium">
            {invitation
              ? 'Accepting secure workspace invitation…'
              : 'Verifying system authorizations…'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <>
      <TopNavBar />
      <div className="login-page" id="login">
        <div className="login-content-column">
          <Card className="login-card">
            <CardHeader className="login-card-header">
              <img className="login-card-logo" src={BrandFull} alt="EasyOps" />
              <p className="login-card-description">Secure Workspace Authentication</p>
            </CardHeader>

            <CardContent className="login-card-content">
              <div className="login-mode-grid">
                {/* Top Option: Existing User Login */}
                <button
                  onClick={() =>
                    login({ auth0OrgId: orgId ?? undefined, invitation: invitation ?? undefined })
                  }
                  className="login-mode-btn login-mode-btn--featured"
                >
                  <LogIn className="login-mode-icon" size={24} />
                  <span className="login-mode-label">Login</span>
                  <span className="login-mode-sub">Access your existing EasyOps workspace</span>
                </button>

                <button
                  onClick={() =>
                    login({ auth0OrgId: orgId ?? undefined, connection: 'google-oauth2' })
                  }
                  className="login-mode-btn"
                >
                  <Mail className="login-mode-icon" size={24} />
                  <span className="login-mode-label">Login with Google</span>
                  <span className="login-mode-sub">Use the Google account on your invitation</span>
                </button>

                <button
                  onClick={() => login({ auth0OrgId: orgId ?? undefined, connection: 'sms' })}
                  className="login-mode-btn"
                >
                  <Smartphone className="login-mode-icon" size={24} />
                  <span className="login-mode-label">Login with Phone</span>
                  <span className="login-mode-sub">Get a one-time code by SMS</span>
                </button>

                {/* Divider */}
                <div className="relative my-4 ">
                  <div className="flex items-center justify-center ">
                    <span className="w-full border-t border-b-sidebar-accent-foreground " />
                  </div>
                  <div className="flex justify-center text-xs uppercase text-muted-foreground">
                    <span className="text-[#888780]">New to EasyOps?</span>
                  </div>
                </div>

                {/* Option 2: Subscribe & Register — lives on the marketing site */}
                <button
                  onClick={() => window.location.assign(`${MARKETING_ORIGIN}/register`)}
                  className="login-mode-btn"
                >
                  <Sparkles className="login-mode-icon" size={24} />
                  <span className="login-mode-label">Sign Up</span>
                  <span className="login-mode-sub">Sign up for a new EasyOps workspace</span>
                </button>

                {/* Option 3: Request Access — lives on the marketing site */}
                <button
                  onClick={() => window.location.assign(`${MARKETING_ORIGIN}/get-started`)}
                  className="login-mode-btn"
                >
                  <UserPlus className="login-mode-icon" size={24} />
                  <span className="login-mode-label">Request Access</span>
                  <span className="login-mode-sub">
                    Ask your admin for an email or phone invitation
                  </span>
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}

export default LoginPage
