import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

/** D16: label on rows, number on demand. Thresholds are config. */
export const CONFIDENCE_THRESHOLDS = { high: 0.8, medium: 0.5 }
export const confidenceLabel = (c: number): 'High' | 'Medium' | 'Low' =>
  c >= CONFIDENCE_THRESHOLDS.high ? 'High' : c >= CONFIDENCE_THRESHOLDS.medium ? 'Medium' : 'Low'

export const formatTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
