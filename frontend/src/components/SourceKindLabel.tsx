import { Eye, MessageSquareQuote, Sparkles, Globe, BadgeCheck } from 'lucide-react'
import type { SourceKind } from '@/api/types'

const MAP = {
  seen: { Icon: Eye, label: 'Seen' },
  said: { Icon: MessageSquareQuote, label: 'Said' },
  inferred: { Icon: Sparkles, label: 'Inferred' },
  external: { Icon: Globe, label: 'External' },
  confirmed: { Icon: BadgeCheck, label: 'Confirmed' },
} as const

export function SourceKindLabel({ kind }: { kind: SourceKind }) {
  const { Icon, label } = MAP[kind]
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Icon className="size-3.5" aria-hidden />
      {label}
    </span>
  )
}
