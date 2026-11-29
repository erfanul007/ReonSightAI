import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { BrowserRouter, Outlet, Route, Routes } from 'react-router'
import { AppBar } from '@/components/ui'
import { HomePage } from '@/features/home/HomePage'
import { SitePage } from '@/features/site/SitePage'
import { ReportPrintPage } from '@/features/report/ReportPrintPage'
import { HomeownerPage } from '@/features/homeowner/HomeownerPage'
import { PromiseLedgerPage } from '@/features/promises'

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1 } } })

// Installer desktop frame (every board): the app bar over the page. Not on phones (P2 has none), the homeowner link or print.
function InstallerShell() {
  return (
    <div className="flex h-full flex-col">
      <AppBar className="mx-4 mt-4 hidden shrink-0 md:flex" />
      <div className="min-h-0 flex-1">
        <Outlet />
      </div>
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <Routes>
            <Route element={<InstallerShell />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/sites/:siteId" element={<SitePage />} />
              <Route path="/sites/:siteId/promises" element={<PromiseLedgerPage />} />
            </Route>
            <Route path="/sites/:siteId/report/print" element={<ReportPrintPage />} />
            <Route path="/invite/:token" element={<HomeownerPage />} />
          </Routes>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  )
}
