import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { login } from '@/api/http/client'

const inputClass = 'w-full rounded-input border border-border bg-surface px-3 py-2.5 text-sm'

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setError(null)
    setPending(true)
    try {
      await login(String(form.get('email')).trim(), String(form.get('password')))
      queryClient.clear()
      const returnTo = new URLSearchParams(location.search).get('returnTo') ?? ''
      const target = /^\/(?:sites\/[a-z\d-]+)?(?:[?#].*)?$/i.test(returnTo) ? returnTo : '/'
      await navigate(target, { replace: true })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="grid min-h-full place-items-center bg-background px-5 py-12">
      <section aria-labelledby="sign-in-title" className="w-full max-w-sm rounded-card border border-border bg-surface p-7 shadow-sm sm:p-8">
        <div className="mb-7 flex items-center gap-2.5">
          <span aria-hidden className="inline-flex size-8 items-center justify-center rounded-lg bg-primary text-xs font-semibold text-white">RS</span>
          <span className="text-sm font-semibold tracking-tight">ReonSight</span>
        </div>
        <h1 id="sign-in-title" className="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-1 text-sm text-muted-foreground">Use your work account to open your site visits.</p>
        <form onSubmit={(event) => void submit(event)} className="mt-6 flex flex-col gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            Email
            <input className={inputClass} name="email" type="email" autoComplete="username" required maxLength={320} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Password
            <input className={inputClass} name="password" type="password" autoComplete="current-password" required maxLength={200} />
          </label>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <button type="submit" disabled={pending} className="mt-1 rounded-input bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-60">
            {pending ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}
