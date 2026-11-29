import { Link } from 'react-router'
import { Button, Logo } from '@/components/ui'

export function SiteSkeleton() {
  return (
    <div className="daylight flex h-dvh flex-col gap-4 p-6" aria-busy="true" aria-label="Loading the site">
      <div className="flex items-center gap-3">
        <Logo size={38} />
        <div className="space-y-2">
          <div className="skeleton h-5 w-44" />
          <div className="skeleton h-3 w-64" />
        </div>
      </div>
      <div className="flex flex-1 gap-4">
        <div className="skeleton w-[420px] rounded-chat" />
        <div className="skeleton flex-1 rounded-tile" />
      </div>
    </div>
  )
}

/** X1: the assistant explains; one way forward. */
export function SiteError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="daylight grid h-dvh place-items-center p-6">
      <div className="w-full max-w-[440px] rounded-chat bg-ink p-6 text-white">
        <p className="text-[11.5px] font-bold text-coral">Can't reach ReonSight</p>
        <h1 className="mt-2 font-display text-[26px] leading-tight font-extrabold">I can't load this site right now.</h1>
        <p className="mt-2 text-[14px] text-sage">Nothing you uploaded is lost. This is usually the connection or the server restarting.</p>
        <div className="mt-5 flex gap-2">
          <Button variant="sun" onClick={onRetry}>Try again</Button>
          <Link to="/" className="inline-flex min-h-11 items-center rounded-btn px-4 text-[14px] font-bold text-sage hover:text-white">All sites</Link>
        </div>
      </div>
    </div>
  )
}
