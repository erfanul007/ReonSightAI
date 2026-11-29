import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { SiteListPage } from '@/features/sites/SiteListPage'
import { SiteFlowPage } from '@/features/flow/SiteFlowPage'
import { HomeownerPage } from '@/features/homeowner/HomeownerPage'
import { PromiseLedgerPage } from '@/features/promises'

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1 } } })

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<SiteListPage />} />
            <Route path="/sites/:siteId" element={<SiteFlowPage />} />
            <Route path="/sites/:siteId/promises" element={<PromiseLedgerPage />} />
            <Route path="/sites/:siteId/:step" element={<SiteFlowPage />} />
            <Route path="/invite/:token" element={<HomeownerPage />} />
          </Routes>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  )
}
