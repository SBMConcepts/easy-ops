import express, { Request, Response, NextFunction } from 'express'
import cors from 'cors'
import path from 'path'
import { auth } from 'express-openid-connect'

// Internal Middleware & Library Imports
import {
  requireAuth,
  requireOrg,
  requireOperationalAccess,
  requireRole,
} from './lib/auth-middleware.js'
import { errorHandler, notFoundHandler } from './lib/error-handler.js'

// Modular Route Controllers
import sessionRouter from './routes/session.js'
import userinfoRouter from './routes/userinfo.js'
import supabaseTokenRouter from './routes/supabase-token.js'
import authSyncRouter from './routes/auth-sync.js'
import onboardingRouter from './routes/onboarding.js'
import organizationsRouter from './routes/organizations.js'
import orgLookupRouter from './routes/org-lookup.js'
import invitationsRouter from './routes/invitations.js'
import billingRouter from './routes/billing.js'
import attendanceRouter from './routes/org-attendance.js'
import sitesRouter from './routes/org-sites.js'
import departmentsRouter from './routes/org-departments.js'
import rolesRouter from './routes/org-roles.js'
import rosterShiftsRouter from './routes/org-roster-shifts.js'
import shiftsRouter from './routes/org-shifts.js'
import leaveRouter from './routes/org-leave.js'
import complianceRouter from './routes/compliance.js'
import labourForecastingRouter from './routes/labour-forecasting.js'
import payrollExportRouter from './routes/payroll-export.js'
import safetyRouter from './routes/safety.js'
import supportRouter from './routes/support.js'

export type RequestWithRawBody = Request & { rawBody?: Buffer }

export const app = express()

// -----------------------------------------------------------------------------
// 1. Core Server Configuration & Security Headers
// -----------------------------------------------------------------------------
app.disable('x-powered-by')
app.disable('etag')

// Trust primary reverse proxy (Cloudflare Edge / Vercel Proxy)
app.set('trust proxy', 1)

// Standard Cache Controls: Prevent browser caching of sensitive API state
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
  res.setHeader('Surrogate-Control', 'no-store')
  next()
})

// -----------------------------------------------------------------------------
// 2. Strict Origin CORS Policy
// -----------------------------------------------------------------------------
const APP_BASE_URL = (
  process.env.APP_BASE_URL ||
  process.env.BASE_URL ||
  'https://app.easyops.co.za'
)
  .trim()
  .replace(/\/+$/, '')

const ALLOWED_ORIGINS = Array.from(
  new Set(
    [
      APP_BASE_URL,
      'http://localhost:5173',
      'http://localhost:8787',
      'http://localhost:3000',
    ].filter(Boolean)
  )
)

app.use(
  cors({
    origin: (requestOrigin, callback) => {
      // Allow requests with no origin (such as server-to-server webhooks or mobile apps)
      if (!requestOrigin) {
        return callback(null, true)
      }
      const normalizedOrigin = requestOrigin.trim().replace(/\/+$/, '')
      if (ALLOWED_ORIGINS.includes(normalizedOrigin)) {
        return callback(null, true)
      }
      const err = new Error(
        `CORS Policy Error: Origin '${requestOrigin}' is not permitted by app.easyops.co.za boundary.`
      ) as Error & { statusCode?: number }
      err.statusCode = 403
      return callback(err)
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'X-Requested-With'],
  })
)

// Body Parsing Middleware (captures rawBody for Paystack HMAC-SHA512 verification)
app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      const typedReq = req as RequestWithRawBody
      if (typedReq.originalUrl?.startsWith('/api/billing/webhooks/paystack')) {
        typedReq.rawBody = Buffer.from(buf)
      }
    },
  })
)
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

// -----------------------------------------------------------------------------
// 3. OpenID Connect (OIDC) Session Management
// -----------------------------------------------------------------------------
const auth0Domain = (process.env.VITE_AUTH0_DOMAIN || process.env.AUTH0_DOMAIN || '')
  .replace(/^https?:\/\//, '')
  .replace(/\/$/, '')

const sessionSecret =
  process.env.AUTH0_SESSION_SECRET || process.env.AUTH0_SECRET || process.env.AUTH0_SYNC_SECRET

if (process.env.NODE_ENV === 'production' && !sessionSecret) {
  throw new Error('AUTH0_SESSION_SECRET must be set in production')
}

if (process.env.NODE_ENV === 'production' && (!auth0Domain || !process.env.AUTH0_CLIENT_ID)) {
  console.warn('[WARNING] Missing Auth0 Domain or Client ID environment variables.')
}

app.use(
  auth({
    authRequired: false,
    auth0Logout: true,
    secret: sessionSecret || 'dev-only-local-secret-change-me-32chars',
    baseURL: APP_BASE_URL,
    clientID: process.env.AUTH0_CLIENT_ID,
    clientSecret: process.env.AUTH0_CLIENT_SECRET,
    issuerBaseURL: auth0Domain ? `https://${auth0Domain}` : undefined,
    authorizationParams: {
      response_type: 'code',
      audience: process.env.VITE_AUTH0_AUDIENCE || process.env.AUTH0_AUDIENCE,
      scope: 'openid profile email offline_access',
    },
    routes: {
      login: false, // Disabled to use custom /api/login controller with returnTo validation
      callback: '/auth/callback',
      logout: '/auth/logout',
      postLogoutRedirect: APP_BASE_URL,
    },
    session: {
      name: 'easyops_session',
      rolling: true,
      rollingDuration: 24 * 60 * 60, // 24 Hours
      cookie: {
        sameSite: 'Lax',
        secure: process.env.NODE_ENV === 'production',
        httpOnly: true,
      },
    },
  })
)

// -----------------------------------------------------------------------------
// 4. Public Tier Routes & Webhooks
// -----------------------------------------------------------------------------
// System Health Check
app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    platform: 'EasyOps Workforce Management',
    origin: APP_BASE_URL,
    timestamp: new Date().toISOString(),
  })
})

// Organization Public Lookup & Slugs
app.use('/api/org-lookup', orgLookupRouter)

// Public Demo & Sales Lead Requests
app.post('/api/demo-request', (req: Request, res: Response) => {
  const { name, email, company, staff_count } = req.body ?? {}
  if (!email || !name) {
    return res.status(400).json({ error: 'Name and email are required fields.' })
  }
  void company
  void staff_count
  return res.status(200).json({
    status: 'submitted',
    message: 'Demo request received successfully.',
  })
})

// Server-Managed OIDC Login Initiator with returnTo Protection
app.get('/api/login', (req: Request, res: Response) => {
  const { organization, invitation, returnTo, connection } = req.query

  // Enforce relative paths starting with / to prevent open-redirect exploits
  const safeReturnTo =
    typeof returnTo === 'string' &&
    returnTo.startsWith('/') &&
    !returnTo.startsWith('//') &&
    !returnTo.includes(':\\')
      ? returnTo
      : '/app'

  void res.oidc.login({
    returnTo: safeReturnTo,
    authorizationParams: {
      ...(typeof organization === 'string' ? { organization } : {}),
      ...(typeof invitation === 'string' ? { invitation } : {}),
      ...(connection === 'google-oauth2' || connection === 'sms' ? { connection } : {}),
    },
  })
})

// Identity Synchronization Webhook (Auth0 Actions)
app.use('/api/auth/sync', authSyncRouter)

// Paystack Billing Webhook (Validated via HMAC-SHA512 using req.rawBody)
const paystackWebhookRouter = express.Router()
paystackWebhookRouter.use('/', billingRouter)
app.use('/api/billing/webhooks/paystack', paystackWebhookRouter)

// -----------------------------------------------------------------------------
// 5. Authenticated Session Tier Routes (with /api/auth/* aliases)
// -----------------------------------------------------------------------------
app.use('/api/session', requireAuth, sessionRouter)
app.use('/api/auth/session', requireAuth, sessionRouter)
app.use('/api/userinfo', requireAuth, userinfoRouter)
app.use('/api/supabase-token', requireAuth, supabaseTokenRouter)
app.use('/api/auth/supabase-token', requireAuth, supabaseTokenRouter)

// -----------------------------------------------------------------------------
// 6. Operational Feature Tier Routes (Requires Entitlements & Org Context)
// -----------------------------------------------------------------------------
const operationalRouter = express.Router()
operationalRouter.use(requireAuth, requireOrg, requireOperationalAccess)

operationalRouter.use('/onboarding', onboardingRouter)
operationalRouter.use('/organizations', organizationsRouter)
operationalRouter.use('/invitations', requireRole(['owner', 'admin']), invitationsRouter)
operationalRouter.use('/billing', billingRouter)
operationalRouter.use('/attendance', attendanceRouter)
operationalRouter.use('/sites', sitesRouter)
operationalRouter.use('/departments', departmentsRouter)
operationalRouter.use('/roles', rolesRouter)
operationalRouter.use('/roster-shifts', rosterShiftsRouter)
operationalRouter.use('/shifts', shiftsRouter)
operationalRouter.use('/leave', leaveRouter)
operationalRouter.use('/compliance', complianceRouter)
operationalRouter.use('/labour-forecasting', labourForecastingRouter)
operationalRouter.use('/payroll-export', payrollExportRouter)
operationalRouter.use('/safety', safetyRouter)
operationalRouter.use('/support', supportRouter)

app.use('/api', operationalRouter)

// -----------------------------------------------------------------------------
// 7. Static Asset Serving & SPA Fallback
// -----------------------------------------------------------------------------
const staticDir = process.env.STATIC_DIR || path.join(process.cwd(), 'public')
app.use(express.static(staticDir, { maxAge: '1h' }))

// Express 5-compatible SPA fallback for non-API/non-auth GET requests
app.get('/{*splat}', (req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/auth')) {
    return next()
  }
  return res.sendFile(path.join(staticDir, 'index.html'), (err) => {
    if (err) {
      next(err)
    }
  })
})

// -----------------------------------------------------------------------------
// 8. Global Error Handlers
// -----------------------------------------------------------------------------
app.use(notFoundHandler)
app.use(errorHandler)

export default app
