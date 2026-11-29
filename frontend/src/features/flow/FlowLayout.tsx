import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { SiteSnapshot } from '@/api/types'
import { HTTP_MODE } from '@/api/http/client'
import { cn } from '@/lib/utils'
import { InstallerProfile } from '@/features/auth/InstallerProfile'
import { PromiseEntryLink } from '@/features/promises'
import { Stepper } from './Stepper'
import type { StepId } from './steps'

/**
 * The frame of every step: header, stepper, one centered column, sticky footer.
 * `back` and `primary` are the footer's only slots; keep the step body free of navigation.
 */
export function FlowLayout({
  snapshot,
  step,
  title,
  lead,
  back,
  primary,
  wide = false,
  children,
}: {
  snapshot: SiteSnapshot
  step: StepId
  title: string
  lead?: ReactNode
  back?: ReactNode
  primary?: ReactNode
  /** The 3D house and similar visuals may use a wider column. */
  wide?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex min-h-full flex-col bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-6 text-sm">
          <Link to="/" className="font-semibold text-foreground">
            ReonSight
          </Link>
          <span aria-hidden className="text-border">
            /
          </span>
          <span className="truncate text-muted-foreground">{snapshot.site.name}</span>
          <span className="ml-auto" />
          <PromiseEntryLink siteId={snapshot.site.id} />
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden className={cn('size-1.5 rounded-full', HTTP_MODE ? 'bg-supported' : 'bg-unknown')} />
            {HTTP_MODE ? 'Live' : 'Demo replay'}
          </span>
          <InstallerProfile />
        </div>
        <div className="pb-3">
          <Stepper snapshot={snapshot} current={step} wide={wide} />
        </div>
      </header>

      <main className={cn('mx-auto w-full flex-1 px-6 py-7', wide ? 'max-w-5xl' : 'max-w-3xl')}>
        <h1 tabIndex={-1} className="text-2xl font-semibold tracking-tight text-foreground outline-none!">{title}</h1>
        {lead && <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{lead}</p>}
        <div className="mt-5">{children}</div>
      </main>

      {(back || primary) && (
        <footer className="sticky bottom-0 border-t border-border bg-surface/95 backdrop-blur">
          <div className={cn('mx-auto flex h-16 w-full items-center gap-3 px-6', wide ? 'max-w-5xl' : 'max-w-3xl')}>
            <div>{back}</div>
            <div className="ml-auto">{primary}</div>
          </div>
        </footer>
      )}
    </div>
  )
}
