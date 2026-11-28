import { CircleCheck, CircleDashed, CircleHelp, GitCompare, UserRoundSearch } from 'lucide-react'
import type { AnswerStatus } from '@/api/types'
import { cn } from '@/lib/utils'

// UI_UX §2: color + icon + text, never color alone.
const MAP = {
  filled: { Icon: CircleCheck, label: 'Filled', cls: 'text-supported bg-supported/10 border-supported/25' },
  missing: { Icon: CircleDashed, label: 'Missing', cls: 'text-warning bg-warning/10 border-warning/25' },
  conflict: { Icon: GitCompare, label: 'Conflict', cls: 'text-danger bg-danger/10 border-danger/25' },
  needs_human: { Icon: UserRoundSearch, label: 'Needs review', cls: 'text-warning bg-warning/10 border-warning/25' },
  pending: { Icon: CircleHelp, label: 'Pending', cls: 'text-unknown bg-unknown/10 border-unknown/25' },
} as const

export function StatusChip({ status, className }: { status: AnswerStatus | 'pending'; className?: string }) {
  const { Icon, label, cls } = MAP[status]
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', cls, className)}>
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  )
}
