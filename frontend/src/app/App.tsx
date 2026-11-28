import { useEffect } from 'react'
import { HTTP_MODE, UNAUTHORIZED } from '@/api/http/client'
import { LoginPage } from '@/features/auth/LoginPage'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'motion/react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { SiteListPage } from '@/features/sites/SiteListPage'
import { SiteFlowPage } from '@/features/flow/SiteFlowPage'
import { HomeownerPage } from '@/features/homeowner/HomeownerPage'

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5_000, retry: 1 } } })

export function App() {
  useEffect(() => {
    if (!HTTP_MODE) return
    let redirecting = false
    function redirectToLogin() {
      const { pathname, search, hash } = window.location
      if (redirecting || pathname === '/login' || pathname.startsWith('/invite/')) return
      redirecting = true
      window.location.replace('/login?' + new URLSearchParams({ returnTo: pathname + search + hash }))
    }
    window.addEventListener(UNAUTHORIZED, redirectToLogin)
    return () => window.removeEventListener(UNAUTHORIZED, redirectToLogin)
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<SiteListPage />} />
            {HTTP_MODE && <Route path="/login" element={<LoginPage />} />}
            <Route path="/sites/:siteId" element={<SiteFlowPage />} />
            <Route path="/sites/:siteId/:step" element={<SiteFlowPage />} />
            <Route path="/invite/:token" element={<HomeownerPage />} />
          </Routes>
        </BrowserRouter>
      </MotionConfig>
    </QueryClientProvider>
  )
}
