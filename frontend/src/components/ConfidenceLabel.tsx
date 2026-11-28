import { confidenceLabel } from '@/lib/utils'

export function ConfidenceLabel({ value, showNumber = false }: { value: number; showNumber?: boolean }) {
  // NaN = the source gave no confidence; show nothing rather than a made-up "Low · 0%".
  if (!Number.isFinite(value)) return null
  return (
    <span className="text-xs text-muted-foreground tabular" title={`Confidence ${value.toFixed(2)}`}>
      {confidenceLabel(value)}
      {showNumber && ` · ${Math.round(value * 100)}%`}
    </span>
  )
}
