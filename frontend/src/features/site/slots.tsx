// shortcut: placeholders for screens built in parallel (T6, T7, T5); replaced by their real imports at integration.
import type { SiteSnapshot } from '@/api/types'

export function QuestionStage(_: { siteId: string; snapshot: SiteSnapshot; onAllDone: () => void }) {
  return <div className="grid h-full place-items-center rounded-tile bg-ink text-white">Question stage</div>
}
export function UpNext(_: { snapshot: SiteSnapshot; currentId?: string | null; onPick?: (id: string) => void }) {
  return <div className="rounded-tile border border-line bg-surface p-4">Up next</div>
}
export { ReportView } from '@/features/report/ReportView'
export { WhyPanel } from '@/features/why/WhyTrail'
