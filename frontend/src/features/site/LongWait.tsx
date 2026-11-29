import { useEffect, useState } from 'react'
import { Clock } from 'lucide-react'
import { Enter, messageIn } from '@/lib/motion'

const SHOW_AFTER_S = 60

/**
 * A full visit takes the real pipeline 10 to 15 minutes. Past the first minute, say so plainly and that leaving is
 * safe, so the wait reads as work in progress rather than a stuck screen. Short (replayed) runs never show it.
 */
export function LongWait({ startedAt }: { startedAt: string | null }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(t)
  }, [])
  if (!startedAt) return null
  const seconds = (now - new Date(startedAt).getTime()) / 1000
  if (!(seconds >= SHOW_AFTER_S)) return null
  const minutes = Math.floor(seconds / 60)
  return (
    <Enter preset={messageIn} role="status" className="flex items-center gap-2 rounded-card border border-line bg-surface px-3.5 py-2.5 text-[12.5px] text-muted">
      <Clock className="size-3.5 shrink-0" aria-hidden />
      <span>
        Running for <b className="font-semibold text-ink tabular">{minutes} min</b>. A full visit usually takes 10 to 15 minutes; you can
        close this tab, the team keeps working and the result waits here.
      </span>
    </Enter>
  )
}
