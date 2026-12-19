import express, { Request, Response } from 'express'
import cors from 'cors'
import { auth } from 'express-openid-connect'

const app = express()

const IS_PROD = process.env.NODE_ENV === 'production'
const APP_BASE_URL = (process.env.APP_BASE_URL ?? process.env.BASE_URL ?? 'http://localhost:5173')
  .trim()
  .replace(/\/+$/, '')

const SESSION_SECRET = process.env.AUTH0_SESSION_SECRET
if (!SESSION_SECRET && IS_PROD) {
  throw new Error('AUTH0_SESSION_SECRET must be set in production')
}

const ALLOWED_ORIGINS = new Set(
  [
    APP_BASE_URL,
    'https://app.easyops.co.za',
    ...(IS_PROD ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:8787']),
  ].map((u) => u.replace(/\/+$/, ''))
)

app.use(
  cors({
    origin: (requestOrigin, callback) => {
      if (!requestOrigin || ALLOWED_ORIGINS.has(requestOrigin.replace(/\/+$/, ''))) {
        callback(null, true)
      } else {
        callback(new Error('CORS Not Allowed'))
      }
    },
    credentials: true,
  })
)

const issuerHost = (process.env.VITE_AUTH0_DOMAIN ?? process.env.AUTH0_ISSUER_BASE_URL ?? '')
  .replace(/^https?:\/\//, '')
  .replace(/\/+$/, '')

app.use(
  auth({
    authRequired: false,
    auth0Logout: true,
    secret: SESSION_SECRET || 'dev-only-session-secret-change-me-32b',
    baseURL: APP_BASE_URL,
    clientID: process.env.AUTH0_CLIENT_ID,
    clientSecret: process.env.AUTH0_CLIENT_SECRET,
    issuerBaseURL: `https://${issuerHost}`,
    routes: {
      login: false,
      callback: '/auth/callback',
      logout: '/auth/logout',
      postLogoutRedirect: APP_BASE_URL,
    },
    session: {
      name: 'easyops_session',
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'Lax',
        secure: IS_PROD,
      },
    },
  })
)

function sanitizeServerReturnTo(urlParam: unknown): string {
  if (typeof urlParam !== 'string') return '/dashboard'
  if (urlParam.startsWith('/') && !urlParam.startsWith('//') && !urlParam.includes(':\\')) {
    return urlParam
  }
  return '/dashboard'
}

app.get('/api/login', (req: Request, res: Response) => {
  const { organization, invitation, returnTo, connection } = req.query
  const safeReturnTo = sanitizeServerReturnTo(returnTo)

  void res.oidc.login({
    returnTo: safeReturnTo,
    authorizationParams: {
      ...(typeof organization === 'string' ? { organization } : {}),
      ...(typeof invitation === 'string' ? { invitation } : {}),
      ...(connection === 'google-oauth2' || connection === 'sms' ? { connection } : {}),
    },
  })
})

export default app
