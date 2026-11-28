import { InstallerProfile } from '@/features/auth/InstallerProfile'
import { Link } from 'react-router'
import {
  AlertCircle,
  ArrowRight,
  BatteryCharging,
  Building2,
  CalendarClock,
  Flame,
  Plus,
  RefreshCw,
  Sun,
} from 'lucide-react'
import { useSites } from '@/api/hooks'
import type { SiteSummary } from '@/api/types'
import { cn } from '@/lib/utils'

const SCOPE_META: Record<SiteSummary['scope'][number], { label: string; Icon: typeof Sun }> = {
  pv: { label: 'PV', Icon: Sun },
  battery: { label: 'Battery', Icon: BatteryCharging },
  heat_pump: { label: 'Heat pump', Icon: Flame },
}

function formatUpdated(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function SiteListPage() {
  const { data: sites, isLoading, error, refetch } = useSites()

  return (
    <div className="min-h-full bg-background text-foreground">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-7 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-white">
              RS
            </span>
            <span className="text-sm font-semibold tracking-tight">ReonSight</span>
            <span className="text-border">/</span>
            <span className="text-sm text-muted-foreground">Sites</span>
          </div>

          <div className="ml-auto"><InstallerProfile /></div>
          <div className="group relative inline-flex">
            <button
              type="button"
              disabled
              title="Coming soon"
              aria-describedby="new-site-tooltip"
              className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-[var(--radius-input)] border border-border bg-surface px-3 py-1.5 text-sm font-medium text-muted-foreground opacity-65"
            >
              <Plus className="size-4" aria-hidden />
              New site
            </button>
            <span
              id="new-site-tooltip"
              role="tooltip"
              className="pointer-events-none absolute top-full right-0 z-10 mt-1.5 hidden rounded-md bg-foreground px-2 py-1 text-xs font-medium whitespace-nowrap text-surface shadow-sm group-hover:block group-focus-within:block"
            >
              Coming soon
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Site visits</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Review property evidence, resolve open questions, and prepare checklists for planning.
            </p>
          </div>
          {sites && (
            <p className="text-xs font-medium text-muted-foreground tabular">
              {sites.length} {sites.length === 1 ? 'site' : 'sites'}
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-4 rounded-[var(--radius-card)] border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="size-4 shrink-0" aria-hidden />
              <span>Could not load sites: {error instanceof Error ? error.message : String(error)}</span>
            </div>
            <button
              type="button"
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 rounded-md border border-danger/30 bg-surface px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/10"
            >
              <RefreshCw className="size-3.5" aria-hidden />
              Retry
            </button>
          </div>
        )}

        {isLoading && (
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
            <div className="divide-y divide-border">
              {[0, 1].map((idx) => (
                <div key={idx} className="flex items-center justify-between gap-4 px-5 py-4">
                  <div className="space-y-2">
                    <div className="h-4 w-56 rounded bg-background" />
                    <div className="h-3 w-40 rounded bg-background" />
                  </div>
                  <div className="h-6 w-28 rounded bg-background" />
                </div>
              ))}
            </div>
          </div>
        )}

        {sites && sites.length === 0 && (
          <div className="rounded-[var(--radius-card)] border border-border bg-surface px-6 py-12 text-center">
            <Building2 className="mx-auto size-8 text-muted-foreground" aria-hidden />
            <p className="mt-3 text-sm font-medium">No sites yet</p>
            <p className="mt-1 text-xs text-muted-foreground">Site visits will appear here once created.</p>
          </div>
        )}

        {sites && sites.length > 0 && (
          <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
            {sites.map((site) => {
              const pct = site.applicable > 0 ? Math.min(100, Math.round((site.answered / site.applicable) * 100)) : 0
              return (
                <li key={site.id}>
                  <Link
                    to={`/sites/${site.id}`}
                    className="group flex flex-col gap-3 px-5 py-4 transition-colors duration-150 hover:bg-background/70 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                          {site.name}
                        </span>
                        {site.isDemo && (
                          <span className="inline-flex items-center rounded-full border border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                            Demo site
                          </span>
                        )}
                        <span className="inline-flex items-center rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {site.visitLabel}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>{site.address}</span>
                        <span aria-hidden className="text-border">
                          ·
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {site.scope.map((s) => {
                            const { label, Icon } = SCOPE_META[s]
                            return (
                              <span
                                key={s}
                                className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-1.5 py-0.5 text-[11px] font-medium text-foreground"
                              >
                                <Icon className="size-3 text-muted-foreground" aria-hidden />
                                {label}
                              </span>
                            )
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-5 sm:shrink-0">
                      <div className="min-w-28">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium text-foreground tabular">
                            {site.answered}/{site.applicable}
                          </span>
                          <span className="text-muted-foreground">answered</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-background">
                          <div
                            className="h-full rounded-full bg-primary transition-[width] duration-200"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div
                        className={cn(
                          'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium tabular',
                          site.openActions > 0
                            ? 'border-warning/25 bg-warning/10 text-warning'
                            : 'border-supported/25 bg-supported/10 text-supported',
                        )}
                      >
                        {site.openActions > 0
                          ? `${site.openActions} ${site.openActions === 1 ? 'action' : 'actions'} open`
                          : 'No open actions'}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground tabular">
                        <CalendarClock className="size-3.5" aria-hidden />
                        <span>{formatUpdated(site.lastUpdated)}</span>
                      </div>

                      <ArrowRight
                        className="size-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden
                      />
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </main>
    </div>
  )
}
