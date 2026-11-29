import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { MotionConfig, motion } from 'motion/react'
import { BotLayer } from '@/features/bots'
import { useState } from 'react'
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
import { PromiseLedgerPage } from '@/features/promises'

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1 } } })

/** Demo persona switch (D31): the same browser shows the homeowner's page for the open site, or the demo site. */
function RoleSwitch() {
  const navigate = useNavigate()
  const sites = useSites().data ?? []
  const here = useMatch('/sites/:siteId')?.params.siteId
  const siteId = here ?? (sites.find((s) => s.isDemo) ?? sites[0])?.id
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  async function asHomeowner() {
    if (!siteId) return
    setState('busy')
    try {
      const invite = await api.createInvitation(siteId)
      sessionStorage.setItem(DEMO_PERSONA_KEY, siteId)
      navigate(new URL(invite.url, location.origin).pathname)
    } catch {
      setState('failed')
    }
  }
  const tab = 'min-h-8 rounded-full px-3 text-[12.5px] font-semibold'
  return (
    <div role="group" aria-label="View as" className="flex items-center gap-0.5 rounded-full border border-line bg-surface p-[3px]">
      <span aria-current="true" className={`${tab} grid place-items-center bg-ink text-on-ink`}>Installer</span>
      <button type="button" disabled={!siteId || state === 'busy'} onClick={() => void asHomeowner()}
        title="See what the homeowner gets for this site" className={`${tab} text-muted transition enabled:hover:text-ink disabled:cursor-progress`}>
        {state === 'failed' ? 'Homeowner · try again' : 'Homeowner'}
      </button>
    </div>
  )
}

// Installer desktop frame (every board): the app bar over the page. Phones show it on home only (P2 has its own header).
function InstallerShell() {
  const home = useMatch('/')
  const { pathname } = useLocation()
  return (
    <div className="flex h-full flex-col">
      <AppBar className={`mx-4 mt-4 shrink-0 [&>span:last-child]:ml-0 ${home ? '' : 'max-md:hidden'}`}>
        <div className="ml-auto flex items-center gap-3 max-md:hidden">
          <Link to="/pitch" className="min-h-8 rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-muted transition hover:text-ink">The pitch</Link>
          <RoleSwitch />
        </div>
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
      <span><span className="mr-1.5 rounded-md bg-sun px-1.5 py-0.5 text-[10.5px] font-bold text-ink">DEMO</span>Viewing as the homeowner</span>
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
