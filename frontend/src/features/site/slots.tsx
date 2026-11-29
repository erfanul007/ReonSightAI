// shortcut: placeholders for screens built in parallel (T6, T7, T5); replaced by their real imports at integration.
import type { SiteSnapshot } from '@/api/types'

export function QuestionStage(_: { siteId: string; snapshot: SiteSnapshot; onAllDone: () => void }) {
  return <div className="grid h-full place-items-center rounded-tile bg-ink text-white">Question stage</div>
}
export function UpNext(_: { snapshot: SiteSnapshot; currentId?: string | null; onPick?: (id: string) => void }) {
  return <div className="rounded-tile border border-line bg-surface p-4">Up next</div>
}
export function ReportView(_: { snapshot: SiteSnapshot; onAsk?: () => void }) {
  return <div className="grid h-[600px] place-items-center rounded-tile border border-line bg-surface">Report</div>
}
export function WhyPanel(_: { snapshot: SiteSnapshot; itemId: string; onClose: () => void }) {
  return null
}
