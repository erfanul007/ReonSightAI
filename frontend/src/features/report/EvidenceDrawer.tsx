// Evidence gallery & visits drawer: browse every source in the visit, add more files or notes after analysis,
// and list/create site visits (GET/POST /sites/{id}/visits).
import { useRef, useState, type FormEvent } from 'react'
import { Calendar, Plus, Upload, X } from 'lucide-react'
import { useCreateVisit, useUploadEvidence, useVisits } from '@/api/hooks'
import type { Evidence, EvidenceRef, SiteSnapshot } from '@/api/types'
import { Button, Eyebrow, IconButton, TextArea, TextInput, Tile } from '@/components/ui'
import { cn, formatTime } from '@/lib/utils'

const GLYPH: Partial<Record<Evidence['kind'], string>> = { transcript: '“', note: '✎', voice_note: '●', human: '✎' }
const KIND_TITLE: Record<Evidence['kind'], string> = {
  photo: 'Photo',
  video: 'Video clip',
  transcript: 'Transcript',
  note: 'Note',
  voice_note: 'Voice note',
  human: 'Human input',
}

export function EvidenceDrawer({
  siteId,
  snapshot,
  onOpenEvidence,
  onClose,
}: {
  siteId: string
  snapshot: SiteSnapshot
  onOpenEvidence: (ref: EvidenceRef) => void
  onClose: () => void
}) {
  const visits = useVisits(siteId)
  const createVisit = useCreateVisit(siteId)
  const upload = useUploadEvidence(siteId)
  const fileInput = useRef<HTMLInputElement>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [visitOpen, setVisitOpen] = useState(false)
  const [visitLabel, setVisitLabel] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const handleFiles = async (files: File[]) => {
    if (!files.length) return
    setNotice(null)
    try {
      const added = await upload.mutateAsync(files)
      setNotice(`Added ${added.length} ${added.length === 1 ? 'source' : 'sources'}. Re-run analysis to update answers.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed.')
    }
  }

  const handleNote = async (e: FormEvent) => {
    e.preventDefault()
    if (!noteText.trim()) return
    setNotice(null)
    try {
      await upload.mutateAsync({ kind: 'note', text: noteText.trim() })
      setNoteText('')
      setNoteOpen(false)
      setNotice('Note added. Re-run analysis to include it.')
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not add note.')
    }
  }

  const handleVisit = async (e: FormEvent) => {
    e.preventDefault()
    if (!visitLabel.trim()) return
    try {
      await createVisit.mutateAsync({ label: visitLabel.trim() })
      setVisitLabel('')
      setVisitOpen(false)
    } catch {
      // handled by mutation error state
    }
  }

  return (
    <Tile role="region" aria-label="Visit evidence and history" className="grid gap-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Eyebrow as="p">How we know · every source in this site</Eyebrow>
          <h3 className="mt-1 font-display text-2xl leading-tight">Sources & visits</h3>
        </div>
        <IconButton label="Close sources" icon={X} onClick={onClose} className="-mt-1 -mr-1.5" />
      </header>

      <section className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Eyebrow as="h4" caps={false}>Site visits</Eyebrow>
          <Button variant="ghost" className="min-h-8 px-2.5 py-1 text-xs" onClick={() => setVisitOpen((v) => !v)}>
            <Plus aria-hidden className="size-3.5" />
            New visit
          </Button>
        </div>
        {visitOpen && (
          <form onSubmit={(e) => void handleVisit(e)} className="flex flex-wrap items-center gap-2 rounded-card bg-sand p-2.5">
            <TextInput
              value={visitLabel}
              onChange={(e) => setVisitLabel(e.target.value)}
              placeholder="e.g. Follow-up visit 02"
              aria-label="Visit label"
              className="min-w-44 flex-1"
            />
            <Button type="submit" variant="ink" disabled={createVisit.isPending || !visitLabel.trim()}>
              {createVisit.isPending ? 'Saving…' : 'Create visit'}
            </Button>
          </form>
        )}
        {createVisit.isError && (
          <p role="alert" className="text-xs font-semibold text-coral-text">
            {createVisit.error instanceof Error ? createVisit.error.message : 'Could not create visit.'}
          </p>
        )}
        <ul className="flex flex-wrap gap-2">
          {(visits.data ?? []).map((v) => (
            <li key={v.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-3 py-1 text-xs font-semibold">
              <Calendar aria-hidden className="size-3.5 text-muted" />
              <span>{v.label}</span>
              <span className="text-muted">· {new Date(v.visitedAt ?? v.createdAt).toLocaleDateString()}</span>
            </li>
          ))}
          {!visits.isPending && !(visits.data?.length) && (
            <li className="text-xs text-muted">{snapshot.site.visitLabel}</li>
          )}
        </ul>
      </section>

      <section className="grid gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Eyebrow as="h4" caps={false}>Uploaded evidence ({snapshot.evidence.length})</Eyebrow>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" className="min-h-8 px-2.5 py-1 text-xs" disabled={upload.isPending} onClick={() => fileInput.current?.click()}>
              <Upload aria-hidden className="size-3.5" />
              {upload.isPending ? 'Uploading…' : 'Add files'}
            </Button>
            <Button variant="ghost" className="min-h-8 px-2.5 py-1 text-xs" disabled={upload.isPending} onClick={() => setNoteOpen((v) => !v)}>
              Add note
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const f = [...(e.target.files ?? [])]
                e.target.value = ''
                void handleFiles(f)
              }}
            />
          </div>
        </div>

        {noteOpen && (
          <form onSubmit={(e) => void handleNote(e)} className="grid gap-2 rounded-card bg-sand p-3">
            <TextArea
              rows={2}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="Write a site note (e.g. main fuse checked on site: 35 A)…"
              aria-label="Site note"
            />
            <div className="flex gap-2">
              <Button type="submit" variant="ink" disabled={upload.isPending || !noteText.trim()}>Save note</Button>
              <Button variant="link" onClick={() => setNoteOpen(false)}>Cancel</Button>
            </div>
          </form>
        )}

        {notice && <p role="status" className="text-xs font-semibold text-leaf">{notice}</p>}

        {snapshot.evidence.length === 0 ? (
          <p className="rounded-card bg-sand px-3 py-2 text-sm text-muted">No evidence uploaded yet.</p>
        ) : (
          <ul className="grid max-h-[340px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 md:grid-cols-4">
            {snapshot.evidence.map((e) => {
              const src = e.kind === 'photo' ? (e.thumbUrl ?? e.url) : e.thumbUrl
              const sourceKind = e.kind === 'transcript' ? 'said' : e.kind === 'human' ? 'confirmed' : 'seen'
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    onClick={() => onOpenEvidence({ evidenceId: e.id, sourceKind })}
                    className="group grid w-full overflow-hidden rounded-control border border-line bg-surface text-left text-xs transition hover:border-ink"
                  >
                    {src ? (
                      <img src={src} alt={e.label} className="block h-20 w-full object-cover" loading="lazy" />
                    ) : (
                      <span
                        aria-hidden
                        className={cn(
                          'grid h-20 place-items-center font-display text-2xl',
                          e.kind === 'video' ? 'bg-ink text-sun' : 'bg-sand text-ink',
                        )}
                      >
                        {e.kind === 'video' ? '▶' : (GLYPH[e.kind] ?? '·')}
                      </span>
                    )}
                    <span className="grid gap-0.5 p-2">
                      <b className="truncate text-ink">{e.id}</b>
                      <span className="truncate text-[11px] text-muted">
                        {KIND_TITLE[e.kind]}
                        {e.durationSeconds !== undefined && ` · ${formatTime(e.durationSeconds)}`}
                        {e.contributor === 'homeowner' && ' · homeowner'}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </Tile>
  )
}
