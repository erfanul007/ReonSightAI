import { ChevronRight } from 'lucide-react'
import { InstallerProfile } from '@/features/auth/InstallerProfile'
import { Link } from 'react-router'
import { useSites, useSnapshot } from '@/api/hooks'
import { HTTP_MODE } from '@/api/http/client'
import type { SiteSummary } from '@/api/types'
import { Button } from '@/components/Button'

const updatedDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

function SiteState({ site }: { site: SiteSummary }) {
  if (site.openActions > 0) return `Ready for review · ${site.openActions} open`
  if (site.answered > 0) return `Checklist · ${site.answered} of ${site.applicable} answered`
  // The live list does not report visit progress yet.
  if (HTTP_MODE) return 'Site visit'
  return <MockVisitState siteId={site.id} />
}

function MockVisitState({ siteId }: { siteId: string }) {
  const { data } = useSnapshot(siteId)
  if (!data) return 'Site visit'
  if (data.evidence.length === 0) return 'No evidence yet'
  if (data.run.status === 'running') return 'Analysis running'
  if (data.run.status === 'failed') return 'Analysis failed'
  if (data.run.status === 'idle' || data.run.status === 'stale') return 'Ready to analyse'
  return 'Checklist ready to review'
}

export function SiteListPage() {
  const { data: sites, isLoading, error, isFetching, refetch } = useSites()

  return (
    <div className="min-h-full bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center px-6 text-sm font-semibold">
          ReonSight
          <div className="ml-auto font-normal"><InstallerProfile /></div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-6 py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Sites</h1>

        {isLoading && <p className="mt-6 text-sm text-muted-foreground" role="status">Loading sites…</p>}
        {error && (
          <div className="mt-6 flex flex-wrap items-baseline gap-x-3 text-sm text-muted-foreground" role="alert">
            <p>Couldn’t load the sites.</p>
            <Button variant="link" disabled={isFetching} onClick={() => void refetch()}>Retry</Button>
          </div>
        )}
        {sites?.length === 0 && <p className="mt-6 text-sm text-muted-foreground">No sites yet.</p>}

        {sites && sites.length > 0 && (
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {sites.map((site) => {
              const date = new Date(site.lastUpdated)
              const hasDate = !Number.isNaN(date.getTime())
              return (
                <li key={site.id}>
                  <Link
                    to={`/sites/${encodeURIComponent(site.id)}`}
                    className="group -mx-3 my-2 flex items-start gap-3 rounded-lg px-3 py-2 hover:bg-surface"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <h2 className="text-base font-medium text-foreground">
                        {site.name}
                        {site.isDemo && (
                          <span className="ml-1 text-xs font-normal text-muted-foreground"> Demo</span>
                        )}
                      </h2>
                      {site.address && <p className="text-sm">{site.address}</p>}
                      <p className="text-xs text-muted-foreground"><SiteState site={site} /></p>
                      {hasDate && (
                        <time dateTime={site.lastUpdated} className="block text-xs text-muted-foreground sm:hidden">
                          Updated {updatedDate.format(date)}
                        </time>
                      )}
                    </div>
                    {hasDate && (
                      <time dateTime={site.lastUpdated} className="hidden shrink-0 self-center text-xs text-muted-foreground sm:block">
                        Updated {updatedDate.format(date)}
                      </time>
                    )}
                    <ChevronRight aria-hidden className="size-4 shrink-0 self-center text-muted-foreground" />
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
