import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, RotateCcw } from 'lucide-react'
import type { SiteSnapshot } from '@/api/types'
import { Button, Logo, Pill, Tag } from '@/components/ui'
import { joinParts, scopeLabel, shortName, town, visitDay } from '@/lib/domain'
import { pillState } from '@/features/assistant/templates'

/** `onRun`: shown as "Run again" while the result is stale or the last run stopped, so the fix is one click from the status. */
export function SiteHeader({ snapshot, right, onRun, running }: { snapshot: SiteSnapshot; right?: ReactNode; onRun?: () => void; running?: boolean }) {
  const pill = pillState(snapshot)
  const s = snapshot.site
  return (
    <header className="no-print flex items-center justify-between gap-4 px-6 pt-5 pb-4">
      <div className="flex min-w-0 items-center gap-3">
        <Link
          to="/"
          aria-label="All sites"
          className="group relative grid shrink-0 place-items-center rounded-[11px] transition-transform hover:-translate-y-px"
        >
          <Logo size={38} />
          <span className="absolute -left-1 grid size-4 -translate-x-full place-items-center opacity-0 transition-opacity group-hover:opacity-100">
            <ChevronLeft className="size-4 text-muted" aria-hidden />
          </span>
        </Link>
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 truncate font-display text-[24px] leading-none font-extrabold tracking-[-0.03em]">
            {shortName(s.name)}
            {s.isDemo && <Tag tone="ink" className="px-2 py-0 text-[10px] tracking-[0.06em]">DEMO</Tag>}
          </h1>
          <p className="mt-1 truncate text-[12.5px] text-muted">
            {joinParts(s.address && town(s.address), scopeLabel(s.scope), `visit of ${visitDay(s.lastUpdated)}`)}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {right}
        <Pill tone={pill.tone} live={pill.live}>{pill.text}</Pill>
        {onRun && (snapshot.run.status === 'stale' || snapshot.run.status === 'failed') && snapshot.evidence.length > 0 && (
          <Button variant="sun" size="sm" onClick={onRun} disabled={running}>
            <RotateCcw className="size-3.5" aria-hidden /> {running ? 'Starting…' : 'Run again'}
          </Button>
        )}
      </div>
    </header>
  )
}
