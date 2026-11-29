import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { HomePage } from '@/features/home/HomePage'
import { SitePage } from '@/features/site/SitePage'
import { PrintReportPage } from '@/features/report/PrintReportPage'
import { HomeownerPage } from '@/features/homeowner/HomeownerPage'
import { PromiseLedgerPage } from '@/features/promises'
import { SiteError } from '@/features/site/SiteStates'
import { isNotFound } from '@/lib/utils'

// A missing site or route will not appear on a retry; everything else gets one more try.
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, retry: (count, error) => !isNotFound(error) && count < 1 } },
})

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/sites/:siteId" element={<SitePage />} />
            <Route path="/sites/:siteId/promises" element={<PromiseLedgerPage />} />
            <Route path="/sites/:siteId/report/print" element={<PrintReportPage />} />
            <Route path="/invite/:token" element={<HomeownerPage />} />
            <Route path="*" element={<SiteError notFound />} />
          </Routes>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  )
}
