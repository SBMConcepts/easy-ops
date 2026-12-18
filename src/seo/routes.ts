export const SITE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_MARKETING_URL) ||
  process.env.VITE_MARKETING_URL ||
  'https://www.easyops.co.za'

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
      'Cloud-native workforce management platform designed for multi-site operations, shift scheduling, and statutory compliance.',
  },
  {
    path: '/features',
    title: 'Features & Capabilities | EasyOps',
    description:
      'Explore automated attendance logging, AI labour forecasting, and statutory BCEA compliance controls.',
  },
  {
    path: '/schools',
    title: 'Educational Institutions & Schools | EasyOps',
    description:
      'Workforce management tailored for schools, multi-campus shift schedules, and academic staff operations.',
  },
  {
    path: '/pricing',
    title: 'Transparent Pricing Plans | EasyOps',
    description: 'Flexible workforce management pricing options for growing African enterprises.',
  },
]

export const NOINDEX_PREFIXES: string[] = ['/auth', '/api', '/login', '/error', '/workspace']

export const AUTH_SEO: RouteMeta = {
  path: '/login',
  title: 'Sign In | EasyOps Platform',
  description: 'Access your EasyOps workforce management portal.',
  noindex: true,
}
