import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { MotionConfig, motion } from 'motion/react'
import { BotLayer } from '@/features/bots'
import { useEffect, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { BrowserRouter, Link, Outlet, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router'
import { api } from '@/api'
import { useSites } from '@/api/hooks'
import { AppBar } from '@/components/ui'
import { HomePage } from '@/features/home/HomePage'
import { SitePage } from '@/features/site/SitePage'
import { ReportPrintPage } from '@/features/report/ReportPrintPage'
import { DEMO_PERSONA_KEY, HomeownerPage } from '@/features/homeowner/HomeownerPage'
import { PitchPage } from '@/features/pitch/PitchPage'
import { phaseIn } from '@/lib/motion'
import { isNotFound } from '@/lib/utils'
import { PromiseLedgerPage } from '@/features/promises'

// A missing site or route will not appear on a retry; everything else gets one more try.
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, retry: (count, error) => !isNotFound(error) && count < 1 } },
})

function NotFoundPage() {
  return (
    <main className="grid min-h-full place-items-center p-6">
      <div className="grid w-full max-w-[440px] gap-3 rounded-tile bg-ink p-6 text-white">
        <p className="text-[11.5px] font-bold text-coral">Not found</p>
        <h1 className="font-display text-[26px] leading-tight font-extrabold">There's nothing at this address.</h1>
        <p className="text-sm text-sage">The link may be old, or the site was removed. Your other sites are where you left them.</p>
        <Link to="/" className="mt-2 inline-flex min-h-11 justify-self-start items-center rounded-control bg-sun px-4 text-sm font-bold text-ink">
          All sites
        </Link>
      </div>
    </main>
  )
}

// The two demo users (D31, D56). There is no login: the installer is the default, the homeowner is one invite away.
const INSTALLER = { initials: 'CC', name: 'Clara Consultant', role: 'Installer' }
const HOMEOWNER = { initials: 'HF', name: 'Hanna Fischer', role: 'Homeowner' }

/** The user chip is a menu: who you are, and the other profile to switch to (the homeowner of the open site). */
function ProfileMenu() {
  const navigate = useNavigate()
  const sites = useSites().data ?? []
  const here = useMatch('/sites/:siteId')?.params.siteId
  const site = sites.find((s) => s.id === here) ?? sites.find((s) => s.isDemo) ?? sites[0]
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  async function asHomeowner() {
    if (!site) return
    setState('busy')
    try {
      const invite = await api.createInvitation(site.id)
      sessionStorage.setItem(DEMO_PERSONA_KEY, site.id)
      navigate(new URL(invite.url, location.origin).pathname)
    } catch {
      setState('failed')
    }
  }
  const avatar = 'grid size-7 shrink-0 place-items-center rounded-full font-display text-[11px]'
  const row = 'flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-[13px]'
  return (
    <div className="relative" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2.5 rounded-full border border-line bg-surface py-[5px] pr-2.5 pl-[5px] text-[13px] font-semibold transition hover:border-ink">
        <span aria-hidden className={`${avatar} bg-sky-soft text-sky`}>{INSTALLER.initials}</span>
        {INSTALLER.name}
        <ChevronDown aria-hidden className={`size-4 text-muted transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close the menu" tabIndex={-1} onClick={() => setOpen(false)} className="fixed inset-0 z-30 cursor-default" />
          <div role="menu" aria-label="Switch profile" className="absolute right-0 z-40 mt-2 w-[290px] rounded-card border border-line bg-surface p-1.5 shadow-[0_12px_30px_-12px_rgb(16_36_28/35%)]">
            <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-bold tracking-[.04em] text-muted uppercase">Switch profile</p>
            <div role="menuitemradio" aria-checked="true" tabIndex={0} className={`${row} bg-sand`}>
              <span aria-hidden className={`${avatar} bg-sky-soft text-sky`}>{INSTALLER.initials}</span>
              <span className="min-w-0 flex-1"><b className="block">{INSTALLER.name}</b><small className="text-muted">{INSTALLER.role}</small></span>
              <Check aria-hidden className="size-4 text-leaf" strokeWidth={3} />
            </div>
            <button type="button" role="menuitemradio" aria-checked="false" disabled={!site || state === 'busy'} onClick={() => void asHomeowner()}
              className={`${row} transition enabled:hover:bg-sand disabled:cursor-not-allowed disabled:opacity-60`}>
              <span aria-hidden className={`${avatar} bg-sun-soft text-sun-text`}>{HOMEOWNER.initials}</span>
              <span className="min-w-0 flex-1">
                <b className="block">{HOMEOWNER.name}</b>
                <small className="block truncate text-muted">{site ? `${HOMEOWNER.role} · ${site.address?.split(',')[0] || site.name}` : `${HOMEOWNER.role} · open a site first`}</small>
              </span>
            </button>
            {state === 'failed' && <p role="alert" className="px-2.5 py-1.5 text-xs font-semibold text-coral-text">That didn't switch. Try again.</p>}
          </div>
        </>
      )}
    </div>
  )
}

// Installer desktop frame (every board): the app bar over the page. Phones show it on home only (P2 has its own header).
function InstallerShell() {
  const home = useMatch('/')
  const { pathname } = useLocation()
  // A browser left in the homeowner role (its site gone, or an installer page opened by hand) is refused the
  // installer's data. Switch back once instead of telling the installer the API is offline.
  const sites = useSites()
  const qc = useQueryClient()
  const refused = [401, 403].includes((sites.error as { status?: number } | null)?.status ?? 0) // bad session, or a homeowner's
  useEffect(() => {
    if (refused) void api.asProfessional().then(() => qc.invalidateQueries()).catch(() => undefined)
  }, [refused, qc])
  return (
    <div className="flex h-full flex-col">
      <AppBar className={`mx-4 mt-4 shrink-0 ${home ? '' : 'max-md:hidden'}`} userSlot={<ProfileMenu />}>
        <Link to="/pitch" className="ml-auto min-h-8 rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-muted transition hover:text-ink max-md:hidden">The pitch</Link>
      </AppBar>
      {/* one journey: a page change rises in like every other step, never a hard cut */}
      <motion.div key={pathname} initial={phaseIn.initial} animate={phaseIn.animate} transition={phaseIn.transition} className="min-h-0 flex-1">
        <Outlet />
      </motion.div>
    </div>
  )
}

/** Shown on the homeowner page only after the demo switch; a real invite link never sets the flag. */
function DemoPersonaBar() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const siteId = sessionStorage.getItem(DEMO_PERSONA_KEY)
  if (!siteId) return null
  async function back() {
    await api.asProfessional().catch(() => undefined)
    sessionStorage.removeItem(DEMO_PERSONA_KEY)
    await qc.invalidateQueries()
    navigate(`/sites/${siteId}`)
  }
  return (
    <div className="sticky top-0 z-20 flex items-center justify-center gap-3 bg-ink px-4 py-2 text-[12.5px] font-semibold text-on-ink">
      <span><span className="mr-1.5 rounded-md bg-sun px-1.5 py-0.5 text-[10.5px] font-bold text-ink">DEMO</span>Viewing as {HOMEOWNER.name}, the homeowner</span>
      <button type="button" onClick={() => void back()} className="min-h-8 rounded-full bg-surface px-3 text-ink hover:bg-sun-soft">Back to installer</button>
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BotLayer />
        <BrowserRouter>
          <Routes>
            <Route element={<InstallerShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/sites/:siteId" element={<SitePage />} />
              <Route path="/sites/:siteId/promises" element={<PromiseLedgerPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
            <Route path="/sites/:siteId/report/print" element={<ReportPrintPage />} />
            <Route path="/pitch" element={<PitchPage />} />
            <Route path="/invite/:token" element={<><DemoPersonaBar /><HomeownerPage /></>} />
          </Routes>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  )
}
