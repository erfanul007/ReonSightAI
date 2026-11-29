import { motion, useReducedMotion } from 'motion/react'
import { FileText, Film, Image as ImageIcon, StickyNote, AlertTriangle, Play } from 'lucide-react'
import type { Evidence, SiteSnapshot } from '@/api/types'
import { Button, Logo } from '@/components/ui'
import { cn, formatTime } from '@/lib/utils'
import { shortName } from '@/lib/domain'
import { ChatPanel, type CardHandlers } from '@/features/assistant/ChatPanel'
import type { Message } from '@/features/assistant/templates'
import { DropZone } from './DropZone'

/** J3 start: the chat is the stage. Once files are in, the cards stream left and the assistant moves right. */
export function StartStage({
  snapshot,
  uploading,
  uploadError,
  onFiles,
  onNote,
  onStart,
  starting,
  messages,
  handlers,
}: {
  snapshot: SiteSnapshot
  uploading: boolean
  uploadError: string | null
  onFiles: (files: File[]) => void
  onNote: (text: string) => void
  onStart: () => void
  starting: boolean
  messages: Message[]
  handlers: CardHandlers
}) {
  const reduce = useReducedMotion()
  const name = shortName(snapshot.site.name)

  if (snapshot.evidence.length === 0)
    return (
      <div className="grid flex-1 place-items-center overflow-y-auto">
        <div className="w-full max-w-[640px] px-4 text-center">
          <motion.div initial={reduce ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
            <Logo size={44} className="mx-auto" />
            <h2 className="mt-6 font-display text-[44px] leading-[1.02] font-extrabold tracking-[-0.035em] text-balance">
              What did you see at {name}?
            </h2>
            <p className="mx-auto mt-3 max-w-[440px] text-[15px] text-muted">
              Drop the photos, clips and transcript. I'll do the checklist and tell you only what needs you.
            </p>
          </motion.div>
          <motion.div initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}>
            <DropZone className="mt-8 text-left" onFiles={onFiles} onAsk={onNote} busy={uploading} placeholder="Or tell me about the visit…" />
          </motion.div>
          {uploading && <p className="mt-4 text-[13px] text-muted" role="status">Handing it over…</p>}
          {uploadError && <p className="mt-4 text-[13px] font-semibold text-coral-text" role="alert">{uploadError}</p>}
        </div>
      </div>
    )

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <section className="scroll-quiet flex min-h-0 flex-1 flex-col overflow-y-auto pr-1" aria-label="The visit so far">
        <div className="flex items-end justify-between gap-4 pt-2 pb-5">
          <div>
            <h2 className="font-display text-[34px] leading-none font-extrabold tracking-[-0.03em]">The visit so far</h2>
            <p className="mt-2 text-[14px] text-muted">Everything is saved. Add more any time, then let the team read it.</p>
          </div>
          <Button variant="sun" size="lg" onClick={onStart} disabled={starting || uploading}>
            <Play className="size-4" aria-hidden />
            {starting ? 'Starting…' : 'Start the analysis'}
          </Button>
        </div>
        <DropZone onFiles={onFiles} onAsk={onNote} busy={uploading} className="mb-5" placeholder="Add a note…" />
        {uploadError && <p className="mb-4 text-[13px] font-semibold text-coral-text" role="alert">{uploadError}</p>}
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
          {snapshot.evidence.map((e, i) => (
            <motion.li
              key={e.id}
              initial={reduce ? false : { opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.35, delay: Math.min(i, 12) * 0.035, ease: [0.16, 1, 0.3, 1] }}
            >
              <EvidenceCard e={e} />
            </motion.li>
          ))}
        </ul>
      </section>
      <motion.div layoutId="assistant" className="flex w-[400px] shrink-0 xl:w-[420px]">
        <ChatPanel className="flex-1" snapshot={snapshot} messages={messages} handlers={handlers} status={uploading ? 'sorting files' : 'ready'} thinking={uploading} />
      </motion.div>
    </div>
  )
}

const KIND_ICON = { photo: ImageIcon, video: Film, transcript: FileText, note: StickyNote, human: StickyNote }

export function EvidenceCard({ e }: { e: Evidence }) {
  const Icon = KIND_ICON[e.kind]
  const failed = e.processing === 'failed'
  const img = e.thumbUrl ?? e.url
  return (
    <figure className={cn('overflow-hidden rounded-[14px] border bg-surface', failed ? 'border-coral' : 'border-line')}>
      <div className="relative aspect-[4/3] bg-sand">
        {e.kind === 'photo' && img ? (
          <img src={img} alt="" loading="lazy" className="size-full object-cover" />
        ) : e.kind === 'video' ? (
          <div className="grid size-full place-items-center bg-ink text-sun">
            <Film className="size-7" aria-hidden />
          </div>
        ) : (
          <div className="flex size-full flex-col gap-1 p-3 text-[11px] leading-snug text-muted">
            <Icon className="mb-1 size-4 text-ink" aria-hidden />
            <span className="line-clamp-4">{e.text ?? e.segments?.slice(0, 3).map((s) => s.text).join(' ') ?? e.label}</span>
          </div>
        )}
        {e.processing === 'processing' && <span className="absolute inset-x-0 bottom-0 h-1 animate-pulse bg-sun" aria-hidden />}
      </div>
      <figcaption className="px-2.5 py-2">
        <b className="block truncate text-[12px] font-semibold">{e.label}</b>
        <span className={cn('flex items-center gap-1 text-[11px]', failed ? 'font-semibold text-coral-text' : 'text-muted')}>
          {failed && <AlertTriangle className="size-3" aria-hidden />}
          {failed
            ? (e.qualityIssues?.[0] ?? 'could not read')
            : e.kind === 'video' && e.durationSeconds
              ? `${formatTime(e.durationSeconds)} · ${e.processing === 'processed' ? 'read' : 'accepted'}`
              : e.processing === 'processed' ? 'read' : 'accepted'}
        </span>
      </figcaption>
    </figure>
  )
}
