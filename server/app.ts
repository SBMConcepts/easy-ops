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

app.use(
  cors({
    origin: process.env.VITE_APP_URL ?? 'http://localhost:5173',
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type', 'x-api-key'],
  })
)

const oidcBaseURL =
  process.env.OIDC_BASE_URL ??
  process.env.BASE_URL ??
  process.env.APP_URL ??
  'http://localhost:5173'
const auth0Issuer = `https://${(process.env.AUTH0_DOMAIN ?? '')
  .replace(/^https?:\/\//, '')
  .replace(/\/$/, '')}`

app.use(
  auth({
    authRequired: false,
    auth0Logout: true,
    secret: process.env.AUTH0_SECRET,
    baseURL: oidcBaseURL,
    clientID: process.env.AUTH0_CLIENT_ID,
    clientSecret: process.env.AUTH0_CLIENT_SECRET,
    issuerBaseURL: auth0Issuer,
    authorizationParams: {
      response_type: 'code',
      audience: process.env.AUTH0_AUDIENCE,
      scope: 'openid profile email',
    },
    routes: {
      login: false,
      callback: '/api/callback',
      logout: '/api/logout',
      postLogoutRedirect: oidcBaseURL,
    },
    session: {
      rolling: true,
      cookie: { sameSite: 'Lax' },
    },
  })
)

app.post(
  '/api/billing/webhooks/paystack',
  express.raw({ type: 'application/json' }),
  handlePaystackWebhook
)

app.use(express.json({ limit: '1mb' }))

app.get(['/api', '/api/health'], (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() })
})

app.get('/api/login', (req: Request, res: Response) => {
  const { organization, invitation, returnTo, connection } = req.query
  void res.oidc.login({
    returnTo: typeof returnTo === 'string' && returnTo.startsWith('/') ? returnTo : '/app',
    authorizationParams: {
      ...(typeof organization === 'string' ? { organization } : {}),
      ...(typeof invitation === 'string' ? { invitation } : {}),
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
