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
import membersRouter from './routes/org-members.js'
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
const DEFAULT_ORIGINS = [
  'https://app.easyops.co.za',
  'https://easyops.co.za',
  'http://localhost:5173',
]

const ENV_ORIGINS = [
  process.env.APP_BASE_URL,
  process.env.BASE_URL,
  ...(process.env.CORS_ALLOWED_ORIGINS || '').split(','),
]
  .filter((origin): origin is string => Boolean(origin))
  .map((origin) => origin.trim().replace(/\/+$/, ''))

const allowedOrigins = new Set([...DEFAULT_ORIGINS, ...ENV_ORIGINS])

const APP_BASE_URL = (
  process.env.APP_BASE_URL ||
  process.env.BASE_URL ||
  'https://app.easyops.co.za'
)
  .trim()
  .replace(/\/+$/, '')

const isProduction = process.env.NODE_ENV === 'production'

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
// 2. Strict Origin CORS Policy (Single Authoritative Block)
// -----------------------------------------------------------------------------
const corsOptions: cors.CorsOptions = {
  origin: (requestOrigin, callback) => {
    if (!requestOrigin) {
      callback(null, true)
      return
    }
    const normalizedOrigin = requestOrigin.trim().replace(/\/+$/, '')
    callback(null, allowedOrigins.has(normalizedOrigin) ? requestOrigin : false)
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Authorization', 'Content-Type', 'X-Org-Id', 'x-api-key', 'X-Requested-With'],
  optionsSuccessStatus: 204,
}

app.use(cors(corsOptions))
app.options('/{*splat}', cors(corsOptions))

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

const auth0ClientId = process.env.AUTH0_CLIENT_ID || process.env.VITE_AUTH0_CLIENT_ID
const auth0ClientSecret = process.env.AUTH0_CLIENT_SECRET
const auth0Audience = process.env.VITE_AUTH0_AUDIENCE || process.env.AUTH0_AUDIENCE

const sessionSecret =
  process.env.AUTH0_SESSION_SECRET || process.env.AUTH0_SECRET || process.env.AUTH0_SYNC_SECRET

if (isProduction && !sessionSecret) {
  throw new Error('AUTH0_SESSION_SECRET must be set in production')
}

if (isProduction && (!auth0Domain || !auth0ClientId)) {
  console.warn('[WARNING] Missing Auth0 Domain or Client ID environment variables.')
}

app.use(
  auth({
    authRequired: false,
    auth0Logout: true,
    secret: sessionSecret || 'dev-only-local-secret-change-me-32chars',
    baseURL: APP_BASE_URL,
    clientID: auth0ClientId,
    ...(auth0ClientSecret ? { clientSecret: auth0ClientSecret } : {}),
    issuerBaseURL: auth0Domain ? `https://${auth0Domain}` : undefined,
    authorizationParams: {
      response_type: 'code',
      ...(auth0Audience ? { audience: auth0Audience } : {}),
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
        httpOnly: true,
        sameSite: 'Lax',
        secure: isProduction,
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

// Organization Public Lookup & Slugs (router defines /api/org-lookup)
app.use(orgLookupRouter)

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
const handleLogin = (req: Request, res: Response) => {
  const source =
    req.method === 'POST' && req.body && typeof req.body === 'object'
      ? { ...req.query, ...req.body }
      : req.query

  const { organization, invitation, returnTo, connection } = source as Record<string, unknown>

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
      ...(typeof organization === 'string' && organization ? { organization } : {}),
      ...(typeof invitation === 'string' && invitation ? { invitation } : {}),
      ...(connection === 'google-oauth2' || connection === 'sms' ? { connection } : {}),
    },
  })
}

app.get('/api/login', handleLogin)
app.post('/api/login', handleLogin)

// Identity Synchronization Webhook (Auth0 Actions)
app.use('/api/auth/sync', authSyncRouter)

// Public Invitation Validation & Acceptance (outside operationalRouter so invited
// users without an existing org membership or owner/admin role can validate/accept)
const publicInvitationsRouter = express.Router()
publicInvitationsRouter.get('/validate/:token', (req, res, next) => {
  req.url = `/validate/${encodeURIComponent(req.params.token)}`
  invitationsRouter(req, res, next)
})
publicInvitationsRouter.post('/accept', (req, res, next) => {
  req.url = '/accept'
  invitationsRouter(req, res, next)
})
app.use('/api/invitations', publicInvitationsRouter)

// Paystack Billing Webhook (Validated via HMAC-SHA512 using req.rawBody)
const paystackWebhookRouter = express.Router()
paystackWebhookRouter.use('/', billingRouter)
app.use('/api/billing/webhooks/paystack', paystackWebhookRouter)

// -----------------------------------------------------------------------------
// 5. Authenticated Session Tier Routes (with /api/auth/* aliases)
// -----------------------------------------------------------------------------
app.use('/api/session', sessionRouter)
app.use('/api/auth/session', sessionRouter)
app.use('/api/userinfo', requireAuth, userinfoRouter)
app.use('/api/supabase-token', requireAuth, supabaseTokenRouter)
app.use('/api/auth/supabase-token', requireAuth, supabaseTokenRouter)

// -----------------------------------------------------------------------------
// 6. Operational Feature Tier Routes (Requires Entitlements & Org Context)
// -----------------------------------------------------------------------------
const operationalRouter = express.Router()
operationalRouter.use(requireAuth, requireOrg, requireOperationalAccess)

// Routers with relative paths (mounted under /api/*)
operationalRouter.use('/onboarding', onboardingRouter)
operationalRouter.use('/invitations', requireRole(['owner', 'admin']), invitationsRouter)
operationalRouter.use('/billing', billingRouter)
operationalRouter.use('/attendance', attendanceRouter)
operationalRouter.use('/sites', sitesRouter)

app.use('/api', operationalRouter)

// Routers that define full /api/* paths internally (avoid double-prefixing)
app.use(organizationsRouter)
app.use(membersRouter)
app.use(departmentsRouter)
app.use(rolesRouter)
app.use(rosterShiftsRouter)
app.use(shiftsRouter)
app.use(leaveRouter)
app.use(complianceRouter)
app.use(labourForecastingRouter)
app.use(payrollExportRouter)
app.use(safetyRouter)
app.use(supportRouter)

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
