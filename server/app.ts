import express from 'express'
import cors from 'cors'
import { auth } from 'express-openid-connect'

const APP_BASE_URL = process.env.APP_BASE_URL || 'https://app.easyops.co.za'
const AUTH0_SECRET = process.env.AUTH0_SECRET || 'a_long_randomly_generated_string_store_in_env'
const AUTH0_ISSUER_BASE_URL = process.env.AUTH0_ISSUER_BASE_URL || 'https://auth.easyops.co.za'
const AUTH0_CLIENT_ID = process.env.AUTH0_CLIENT_ID
const AUTH0_CLIENT_SECRET = process.env.AUTH0_CLIENT_SECRET

export const app = express()

// 1. Strict Origin CORS Policy
const ALLOWED_ORIGINS = [APP_BASE_URL, 'http://localhost:5173', 'http://localhost:8787']

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (such as server-to-server or mobile apps)
      if (!origin || ALLOWED_ORIGINS.includes(origin)) {
        callback(null, true)
      } else {
        callback(new Error(`CORS Policy Violation: Origin ${origin} not permitted`))
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key'],
  })
)

app.use(express.json())

// 2. OpenID Connect Session Configuration
app.use(
  auth({
    authRequired: false,
    auth0Logout: true,
    secret: AUTH0_SECRET,
    baseURL: APP_BASE_URL,
    clientID: AUTH0_CLIENT_ID,
    clientSecret: AUTH0_CLIENT_SECRET,
    issuerBaseURL: AUTH0_ISSUER_BASE_URL,
    routes: {
      login: '/auth/login',
      callback: '/auth/callback',
      logout: '/auth/logout',
    },
    session: {
      name: 'easyops_session',
      cookie: {
        secure: true,
        sameSite: 'Lax',
        httpOnly: true,
      },
    },
  })
)

// 3. API & Auth Endpoints
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', origin: APP_BASE_URL, timestamp: new Date().toISOString() })
})

app.get('/api/session', (req, res) => {
  if (req.oidc && req.oidc.isAuthenticated()) {
    res.json({ isAuthenticated: true, user: req.oidc.user })
  } else {
    res.json({ isAuthenticated: false })
  }
})

// Paystack Billing Webhook Endpoint
app.post('/api/billing/webhooks/paystack', (req, res) => {
  // Paystack signature verification logic...
  res.status(200).send('Webhook Received')
})

// Auth0 Identity Sync Webhook Endpoint
app.post('/api/auth/sync', (req, res) => {
  const apiKey = req.headers['x-api-key']
  if (apiKey !== process.env.AUTH0_SYNC_SECRET) {
    return res.status(401).json({ error: 'Unauthorized sync request' })
  }
  // User synchronization logic...
  res.status(200).json({ status: 'synced' })
})

export default app
