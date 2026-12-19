import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

const ZAR_FORMATTER = new Intl.NumberFormat('en-ZA', {
  style: 'currency',
  currency: 'ZAR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * Combines conditional class names and merges overlapping Tailwind CSS v4 classes.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

/**
 * Formats ISO timestamps in South African Standard Time (SAST / Africa/Johannesburg).
 */
export function formatTimeZA(isoString?: string | null): string {
  if (!isoString) return '—'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString('en-ZA', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Johannesburg',
  })
}

/**
 * Formats ZAR currency amounts safely for BCEA/ROI displays.
 */
export function formatCurrencyZAR(amount: number): string {
  if (!Number.isFinite(amount)) return '—'
  const normalized = Object.is(amount, -0) ? 0 : amount
  return ZAR_FORMATTER.format(normalized)
}
