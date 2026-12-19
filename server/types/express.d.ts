import type { AuthenticatedUser } from '../lib/auth-middleware'

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser
      orgId?: string
      rawBody?: Buffer
      oidc?: {
        isAuthenticated: () => boolean
        user?: Record<string, unknown>
      }
    }
  }
}
