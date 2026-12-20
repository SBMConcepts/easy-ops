import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, ArrowRight, AlertCircle, Loader2 } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'

export const RegisterPage: React.FC = () => {
  const { login, isLoading: isAuthLoading } = useAuth()

  const [orgName, setOrgName] = useState('')
  const [adminEmail, setAdminEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    const trimmedOrg = orgName.trim()
    if (trimmedOrg.length < 2) {
      setErrorMessage('Enter an organization name (at least 2 characters).')
      return
    }

    setIsSubmitting(true)
    try {
      const onboardingParams = new URLSearchParams({ orgName: trimmedOrg })
      if (adminEmail.trim()) {
        onboardingParams.set('email', adminEmail.trim().toLowerCase())
      }

      const returnTo = `/onboarding?${onboardingParams.toString()}`
      await login({ returnTo })
    } catch (err: unknown) {
      setIsSubmitting(false)
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to start organization registration.'
      )
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:p-8 shadow-xl space-y-6">
        <header className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <Building2 className="h-3.5 w-3.5" />
            EasyOps Workspace
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Create Your Organization</h1>
          <p className="text-sm text-slate-400">
            Authenticate with Auth0 OIDC, then finish provisioning your first site and geofence.
          </p>
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="register-org-name" className="block text-sm font-medium text-slate-200">
              Organization Name
            </label>
            <input
              id="register-org-name"
              type="text"
              required
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="e.g. Highveld Logistics (Pty) Ltd"
              disabled={isSubmitting || isAuthLoading}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="register-admin-email"
              className="block text-sm font-medium text-slate-200"
            >
              Work Email <span className="text-slate-500 font-normal">(optional)</span>
            </label>
            <input
              id="register-admin-email"
              type="email"
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@company.co.za"
              disabled={isSubmitting || isAuthLoading}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
            >
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || isAuthLoading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Redirecting to Sign In…
              </>
            ) : (
              <>
                Continue with Auth0
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <footer className="text-center text-xs text-slate-400">
          Already have an organization?{' '}
          <Link to="/login" className="font-medium text-emerald-400 hover:underline">
            Sign in
          </Link>
        </footer>
      </div>
    </main>
  )
}

export default RegisterPage
