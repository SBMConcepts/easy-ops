export const SITE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_MARKETING_URL) ||
  process.env.VITE_MARKETING_URL ||
  'https://easyops.co.za'

export const APP_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_APP_URL) ||
  process.env.VITE_APP_URL ||
  'https://app.easyops.co.za'

export interface RouteMeta {
  path: string
  title: string
  description: string
  noindex?: boolean
}

export const ACTIVE_ROUTES: RouteMeta[] = [
  {
    path: '/',
    title: 'EasyOps | Workforce Management Platform South Africa',
    description:
      'Cloud-native workforce management platform purpose-built for South African multi-site operations, shift scheduling, and audit compliance.',
  },
  {
    path: '/features',
    title: 'Features & Capabilities | EasyOps',
    description:
      'Explore automated attendance logging, AI labour forecasting, and statutory BCEA compliance controls.',
  },
  {
    path: '/schools',
    title: 'Workforce Management for Schools & Academies | EasyOps',
    description:
      'Specialised shift scheduling, staff allocation, and compliance management for South African educational institutions.',
  },
  {
    path: '/pricing',
    title: 'Plans & Pricing | EasyOps',
    description: 'Transparent workforce management plans for growing businesses across Africa.',
  },
  {
    path: '/contactus',
    title: 'Contact Us | EasyOps',
    description: 'We&apos;d love to hear from you',
  },
]

export const NOINDEX_PREFIXES: string[] = [
  '/app',
  '/auth',
  '/api',
  '/login',
  '/register',
  '/reset-password',
  '/accept-invite',
  '/invite',
  '/notfound',
  '/workspace',
]

export const AUTH_SEO: RouteMeta = {
  path: '/login',
  title: 'Login | EasyOps Portal',
  description: 'Access your EasyOps workforce management workspace.',
  noindex: true,
}

export const NOT_FOUND_SEO: RouteMeta = {
  path: '/404',
  title: 'Page Not Found | EasyOps',
  description: 'The requested page could not be found.',
  noindex: true,
}

/**
 * Resolves SEO metadata for a given path, defaulting to NOINDEX policies for app/auth routes.
 */
export function resolveSeo(path: string): RouteMeta {
  if (path === '/login' || path === '/auth/callback') {
    return AUTH_SEO
  }

  const isNoIndex = NOINDEX_PREFIXES.some((prefix) => path.startsWith(prefix))
  const matchedRoute = ACTIVE_ROUTES.find((r) => r.path === path)

  if (matchedRoute) {
    return { ...matchedRoute, noindex: isNoIndex || matchedRoute.noindex }
  }

  return {
    path,
    title: 'EasyOps Platform',
    description: 'EasyOps Workforce Management Platform',
    noindex: isNoIndex,
  }
}
