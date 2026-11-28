import { AlertOctagon, AlertTriangle, Info } from 'lucide-react'
import type { Severity } from '@/api/types'
import { cn } from '@/lib/utils'

const MAP = {
  critical: { Icon: AlertOctagon, label: 'Critical', cls: 'text-danger bg-danger/10' },
  high: { Icon: AlertTriangle, label: 'High', cls: 'text-danger bg-danger/10' },
  medium: { Icon: AlertTriangle, label: 'Medium', cls: 'text-warning bg-warning/10' },
  low: { Icon: Info, label: 'Low', cls: 'text-unknown bg-unknown/10' },
} as const

export function SeverityBadge({ severity, className }: { severity: Severity; className?: string }) {
  const { Icon, label, cls } = MAP[severity]
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium', cls, className)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  )
}
