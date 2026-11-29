import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

/** D16: label on rows, number on demand. Thresholds are config. */
export const CONFIDENCE_THRESHOLDS = { high: 0.8, medium: 0.5 }
export const confidenceLabel = (c: number): 'High' | 'Medium' | 'Low' =>
  c >= CONFIDENCE_THRESHOLDS.high ? 'High' : c >= CONFIDENCE_THRESHOLDS.medium ? 'Medium' : 'Low'

/** A finding's severity in words ("info priority" reads wrong). */
export const priorityLabel = (severity: 'high' | 'medium' | 'info') => (severity === 'info' ? 'for information' : `${severity} priority`)

/** Site scope in words, as the site title shows it. */
export const SCOPE_LABEL = { pv: 'PV', battery: 'battery', heat_pump: 'heat pump' } as const

export const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** True for a 404 from either the HTTP client (`HttpError`) or the mock (`"404 ..."`). */
export const isNotFound = (err: unknown): boolean =>
  (typeof err === 'object' && err !== null && 'status' in err && (err as { status?: unknown }).status === 404) ||
  (err instanceof Error && /^404\b/.test(err.message))
