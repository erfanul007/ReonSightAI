import { confidenceLabel } from '@/lib/utils'

export function ConfidenceLabel({ value, showNumber = false }: { value: number; showNumber?: boolean }) {
  return (
    <span className="text-xs text-muted-foreground tabular" title={`Confidence ${value.toFixed(2)}`}>
      {confidenceLabel(value)}
      {showNumber && ` · ${Math.round(value * 100)}%`}
    </span>
  )
}
