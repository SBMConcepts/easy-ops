import express, { Request, Response, NextFunction } from 'express'
import cors from 'cors'
import { resolve } from 'node:path'
import { auth } from 'express-openid-connect'

import organizationsRouter from './routes/organizations.js'
import orgLookupRouter from './routes/org-lookup.js'
import demoRequestRouter from './routes/demo-request.js'

import authSyncRouter from './routes/auth-sync.js'

import supabaseTokenRouter from './routes/supabase-token.js'
import userinfoRouter from './routes/userinfo.js'
import sessionRouter from './routes/session.js'
import onboardingRouter from './routes/onboarding.js'
import orgSitesRouter from './routes/org-sites.js'
import orgDepartmentsRouter from './routes/org-departments.js'
import orgRolesRouter from './routes/org-roles.js'
import orgAttendanceRouter from './routes/org-attendance.js'
import orgShiftsRouter from './routes/org-shifts.js'
import orgRosterShiftsRouter from './routes/org-roster-shifts.js'
import orgLeaveRouter from './routes/org-leave.js'
import subscriptionsRouter from './routes/subscriptions.js'
import complianceRouter from './routes/compliance.js'
import labourForecastingRouter from './routes/labour-forecasting.js'
import payrollExportRouter from './routes/payroll-export.js'
import supportRouter from './routes/support.js'
import safetyRouter from './routes/safety.js'
import userCredentialsRouter from './routes/user-credentials.js'
import billingRouter, { handlePaystackWebhook } from './routes/billing.js'

import orgMembersRouter from './routes/org-members.js'
import invitationsRouter from './routes/invitations.js'

import { notFoundHandler, errorHandler } from './lib/error-handler.js'
import { requireOperationalAccess } from './lib/auth-middleware.js'

const app = express()

app.disable('etag')

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.set('Cache-Control', 'no-store')
  next()
})

app.set('trust proxy', 1)

const allowedOrigins = new Set(
  [process.env.APP_BASE_URL, process.env.BASE_URL, 'http://localhost:5173']
    .filter((origin): origin is string => Boolean(origin))
    .map((origin) => origin.trim().replace(/\/+$/, ''))
)

app.use(
  cors({
    origin: (requestOrigin, callback) => {
      if (!requestOrigin) {
        callback(null, true)
        return
      }
      const normalizedOrigin = requestOrigin.trim().replace(/\/+$/, '')
      callback(null, allowedOrigins.has(normalizedOrigin) ? requestOrigin : false)
    },
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'x-api-key'],
  })
)

let oidcMiddleware: ReturnType<typeof auth> | null = null

function getOidcMiddleware(): ReturnType<typeof auth> {
  if (!oidcMiddleware) {
    const oidcBaseURL = (
      process.env.APP_BASE_URL ??
      process.env.BASE_URL ??
      'http://localhost:5173'
    )
      .trim()
      .replace(/\/+$/, '')
    const auth0Domain = (process.env.AUTH0_DOMAIN ?? process.env.VITE_AUTH0_DOMAIN ?? '')
      .replace(/^https?:\/\//, '')
      .replace(/\/$/, '')
      .trim()
    const clientID = (process.env.AUTH0_CLIENT_ID ?? process.env.VITE_AUTH0_CLIENT_ID ?? '').trim()
    const secret = (process.env.AUTH0_SYNC_SECRET ?? '').trim()
    const clientSecret = (process.env.AUTH0_CLIENT_SECRET ?? '').trim()
    const audience = (process.env.AUTH0_AUDIENCE ?? process.env.VITE_AUTH0_AUDIENCE ?? '').trim()

    const missing = [
      !auth0Domain && 'AUTH0_DOMAIN',
      !clientID && 'AUTH0_CLIENT_ID',
      !secret && 'AUTH0_SYNC_SECRET',
    ].filter(Boolean)

    if (missing.length > 0) {
      throw new Error(`Missing required Auth0 OIDC environment variable(s): ${missing.join(', ')}`)
    }

    oidcMiddleware = auth({
      authRequired: false,
      auth0Logout: true,
      secret,
      baseURL: oidcBaseURL,
      clientID,
      ...(clientSecret ? { clientSecret } : {}),
      issuerBaseURL: `https://${auth0Domain}`,
      authorizationParams: {
        response_type: 'code',
        ...(audience ? { audience } : {}),
        scope: 'openid profile email offline_access',
      },
      routes: {
        login: false,
        callback: '/auth/callback',
        logout: '/auth/logout',
        postLogoutRedirect: oidcBaseURL,
      },
      session: {
        rolling: true,
        cookie: { sameSite: 'Lax' },
      },
    })
  }
  return oidcMiddleware
}

app.use((req: Request, res: Response, next: NextFunction) => {
  getOidcMiddleware()(req, res, next)
})

app.get('/api/billing/webhooks/paystack', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', webhook: 'paystack', method: 'POST' })
})

app.post(
  '/api/billing/webhooks/paystack',
  express.raw({ type: 'application/json' }),
  handlePaystackWebhook
)

app.use(express.json({ limit: '1mb' }))

app.get(['/api', '/api/health'], (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() })
})

function isSafeRelativeReturnTo(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !value.includes(':\\')
  )
}

app.get('/api/login', (req: Request, res: Response) => {
  const { organization, invitation, returnTo, connection } = req.query
  const safeReturnTo = isSafeRelativeReturnTo(returnTo) ? returnTo : '/app'
  void res.oidc.login({
    returnTo: safeReturnTo,
    authorizationParams: {
      ...(typeof organization === 'string' && organization.trim()
        ? { organization: organization.trim() }
        : {}),
      ...(typeof invitation === 'string' && invitation.trim()
        ? { invitation: invitation.trim() }
        : {}),
      ...(connection === 'google-oauth2' || connection === 'sms' ? { connection } : {}),
    },
  })
})

app.use(organizationsRouter)
app.use(orgLookupRouter)
app.use(demoRequestRouter)

app.use(authSyncRouter)

app.use(supabaseTokenRouter)
app.use(userinfoRouter)
app.use(sessionRouter)
app.use(onboardingRouter)
app.use(subscriptionsRouter)
app.use(billingRouter)

app.use(invitationsRouter)

// Operational routes require an active/trial/grace billing entitlement.
const operationalRouter = express.Router()
operationalRouter.use(requireOperationalAccess)
operationalRouter.use(orgSitesRouter)
operationalRouter.use(orgDepartmentsRouter)
operationalRouter.use(orgRolesRouter)
operationalRouter.use(orgAttendanceRouter)
operationalRouter.use(orgShiftsRouter)
operationalRouter.use(orgRosterShiftsRouter)
operationalRouter.use(orgLeaveRouter)
operationalRouter.use(complianceRouter)
operationalRouter.use(labourForecastingRouter)
operationalRouter.use(payrollExportRouter)
operationalRouter.use(supportRouter)
operationalRouter.use(safetyRouter)
operationalRouter.use(userCredentialsRouter)
operationalRouter.use(orgMembersRouter)
app.use(operationalRouter)

const publicDir = resolve(process.cwd(), 'public')
app.use(express.static(publicDir))
app.get(/.*/, (req: Request, res: Response, next: NextFunction) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    res.sendFile(resolve(publicDir, 'index.html'), (error) => {
      if (error) next(error)
    })
    return
  }
  next()
})

app.use(notFoundHandler)
app.use(errorHandler)

export default app
