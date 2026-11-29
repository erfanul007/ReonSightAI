import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQueries, useQueryClient } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, Play } from 'lucide-react'
import { api } from '@/api'
import { HTTP_MODE } from '@/api/http/client'
import { unanalysedDemo } from '@/api/mock/mockApi'
import { keys, useSites } from '@/api/hooks'
import type { SiteSnapshot, SiteSummary } from '@/api/types'
import { Logo, Tag } from '@/components/ui'
import { needsYou, openBlockers, phaseOf, shortName, town } from '@/lib/domain'
import { firstName, greeting, initials, useInstaller } from '@/lib/installer'
import { buildHouseModel, IsoHouse } from '@/features/house'
import { DropZone } from '@/features/site/DropZone'
import { cn } from '@/lib/utils'

const EASE = [0.16, 1, 0.3, 1] as const

/** S1 · Ask first: the greeting and the drop-or-ask composer are the home; sites are small chips below. */
export function HomePage() {
  const reduce = useReducedMotion()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const me = useInstaller()
  const sites = useSites()
  const snaps = useQueries({
    queries: (sites.data ?? []).map((s) => ({ queryKey: keys.snapshot(s.id), queryFn: () => api.getSnapshot(s.id) })),
  })
  const [pending, setPending] = useState<File[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useMemo(() => sites.data ?? [], [sites.data])
  const demo = list.find((s) => s.isDemo)

  async function handOver(site: SiteSummary, files: File[]) {
    setBusy(true)
    setError(null)
    try {
      await api.uploadEvidence(site.id, files)
      navigate(`/sites/${site.id}`)
    } catch {
      setError('Those files did not upload. Nothing was lost; try again.')
    } finally {
      setBusy(false)
    }
  }

  function ask(text: string) {
    const lower = text.toLowerCase()
    const match = list.find((s) => lower.includes(shortName(s.name).toLowerCase().split(' ')[0])) ?? demo ?? list[0]
    if (match) navigate(`/sites/${match.id}?ask=${encodeURIComponent(text)}`)
  }

  const name = firstName(me)
  return (
    <div className="daylight flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-6 pt-5">
        <span className="flex items-center gap-2.5">
          <Logo size={34} />
          <span className="font-display text-[17px] font-extrabold tracking-[-0.02em]">ReonSight</span>
        </span>
        {me?.display_name && (
          <span className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3.5 pl-1 text-[13px] font-semibold">
            <span className="grid size-7 place-items-center rounded-full bg-sky-soft text-[11px] font-bold text-sky">{initials(me)}</span>
            {me.display_name}
          </span>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-[1180px] flex-1 flex-col px-6">
        <section className="mx-auto flex w-full max-w-[640px] flex-1 flex-col justify-center py-10 text-center">
          <motion.h1
            initial={reduce ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: EASE }}
            className="font-display text-[clamp(36px,5.2vw,54px)] leading-[1.02] font-extrabold tracking-[-0.04em] text-balance"
          >
            {greeting()}{name ? `, ${name}` : ''}.
            <br />
            <span className="text-ink/90">What did you see today?</span>
          </motion.h1>
          <motion.p
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="mx-auto mt-4 max-w-[460px] text-[15px] text-muted"
          >
            Drop a visit in any order. I'll sort it, fill the checklist and only ask what needs you.
          </motion.p>
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.16, ease: EASE }}
            className="mt-9 text-left"
          >
            {pending ? (
              <WhichSite
                files={pending}
                sites={list}
                busy={busy}
                onPick={(s) => void handOver(s, pending)}
                onCancel={() => setPending(null)}
              />
            ) : (
              <DropZone onFiles={setPending} onAsk={ask} placeholder={(demo ?? list[0]) ? `Or ask: "What's open at ${shortName((demo ?? list[0]).name)}?"` : 'Or ask about a site'} />
            )}
            {error && <p className="mt-3 text-center text-[13px] font-semibold text-coral-text" role="alert">{error}</p>}
          </motion.div>
          {demo && !pending && (
            <DemoCard
              site={demo}
              snapshot={snaps[list.indexOf(demo)]?.data}
              onPlay={async () => {
                // Mock mode replays the visit from the start, clearly labelled DEMO; live mode opens the seeded site.
                if (!HTTP_MODE) {
                  await unanalysedDemo()
                  await api.startRun(demo.id)
                  await qc.invalidateQueries({ queryKey: keys.snapshot(demo.id) })
                }
                navigate(`/sites/${demo.id}`)
              }}
            />
          )}
        </section>

        <section aria-labelledby="your-sites" className="mx-auto w-full max-w-[640px] pb-8">
          <h2 id="your-sites" className="mb-3 text-[12px] font-semibold text-muted">Your sites</h2>
          {sites.isPending ? (
            <div className="flex gap-3">
              {[0, 1].map((i) => <div key={i} className="skeleton h-[92px] flex-1" />)}
            </div>
          ) : sites.isError ? (
            <p className="text-[13px] text-muted">
              I can't reach the server right now. <button className="font-semibold text-ink underline underline-offset-4" onClick={() => void sites.refetch()}>Try again</button>
            </p>
          ) : list.length === 0 ? (
            <p className="text-[13px] text-muted">No sites yet. Drop a visit above to start one.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {list.map((s, i) => (
                <motion.li
                  key={s.id}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.25 + i * 0.05, duration: 0.4, ease: EASE }}
                >
                  <SiteChip site={s} snapshot={snaps[i]?.data} />
                </motion.li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}

function verdict(s: SiteSnapshot | undefined): { tone: 'coral' | 'sun' | 'leaf' | 'stone' | 'sky'; text: string } {
  if (!s) return { tone: 'stone', text: '…' }
  const phase = phaseOf(s)
  if (phase === 'start') return { tone: 'stone', text: s.evidence.length ? 'Not started' : 'Empty' }
  if (phase === 'working') return { tone: 'sun', text: 'Agents working' }
  if (s.run.status === 'failed') return { tone: 'coral', text: 'Run stopped' }
  const blockers = openBlockers(s).length
  if (blockers) return { tone: 'coral', text: blockers === 1 ? '1 blocker' : `${blockers} blockers` }
  if (needsYou(s).length) return { tone: 'sun', text: 'Needs you' }
  return s.readiness.ready ? { tone: 'leaf', text: 'Ready to plan' } : { tone: 'sky', text: 'Waiting on others' }
}

function SiteChip({ site, snapshot }: { site: SiteSummary; snapshot?: SiteSnapshot }) {
  const model = useMemo(() => buildHouseModel(snapshot?.entities ?? [], snapshot?.findings ?? []), [snapshot])
  const v = verdict(snapshot)
  return (
    <Link
      to={`/sites/${site.id}`}
      className="group flex w-full items-center gap-3 rounded-tile border border-line bg-surface p-2.5 pr-4 transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-ink hover:shadow-sticker"
    >
      <span className="relative h-[72px] w-[96px] shrink-0 overflow-hidden rounded-[14px] bg-bg">
        <IsoHouse model={model} size="mini" className="absolute inset-0" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block truncate font-display text-[16px] font-extrabold tracking-[-0.02em]">{shortName(site.name)}</b>
        <span className="flex items-center gap-1.5 text-[12px] text-muted">
          <span className="truncate">{site.address ? town(site.address) : 'No address yet'}</span>
          {site.isDemo && <Tag tone="sun" className="shrink-0 px-1.5 py-0 text-[9.5px] tracking-[0.06em]">DEMO</Tag>}
        </span>
        <Tag tone={v.tone} className="mt-1.5">{v.text}</Tag>
      </span>
      <ArrowRight className="size-4 shrink-0 text-stone transition-[transform,color] group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
    </Link>
  )
}

/** Files are in; the assistant asks only what it can't read: the property. */
function WhichSite({
  files,
  sites,
  busy,
  onPick,
  onCancel,
}: {
  files: File[]
  sites: SiteSummary[]
  busy: boolean
  onPick: (s: SiteSummary) => void
  onCancel: () => void
}) {
  const photos = files.filter((f) => f.type.startsWith('image/')).length
  const clips = files.filter((f) => f.type.startsWith('video/')).length
  const other = files.length - photos - clips
  const got = [photos && `${photos} photo${photos === 1 ? '' : 's'}`, clips && `${clips} clip${clips === 1 ? '' : 's'}`, other && `${other} other file${other === 1 ? '' : 's'}`]
    .filter(Boolean)
    .join(', ')
  return (
    <div className="rounded-[24px] bg-ink p-5 text-white" role="group" aria-label="Which property is this?">
      <p className="text-[14px] text-chat-text">Got {got}. I can't read the address from them.</p>
      <div className="mt-3 rounded-card bg-bg p-4 text-ink">
        <h3 className="font-display text-[18px] font-extrabold tracking-[-0.02em]">Which property is this?</h3>
        <ul className="mt-3 grid gap-2">
          {sites.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onPick(s)}
                className={cn(
                  'flex min-h-12 w-full items-center justify-between rounded-[14px] border-2 border-ink bg-surface px-4 text-left text-[14px] font-semibold transition-[transform,box-shadow]',
                  'hover:-translate-y-px hover:shadow-sticker-sm disabled:opacity-50',
                )}
              >
                {s.address || shortName(s.name)}
                {s.isDemo && <Tag tone="sun" className="text-[10px]">DEMO</Tag>}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onCancel} className="mt-3 text-[13px] font-semibold text-muted underline underline-offset-4 hover:text-ink">
          Cancel
        </button>
      </div>
    </div>
  )
}

/** The first thing a visitor can do: the demo visit, shown as its own finished house, one click from replaying. */
function DemoCard({ site, snapshot, onPlay }: { site: SiteSummary; snapshot?: SiteSnapshot; onPlay: () => void }) {
  const reduce = useReducedMotion()
  const model = useMemo(() => buildHouseModel(snapshot?.entities ?? [], snapshot?.findings ?? []), [snapshot])
  const count = (kind: string) => snapshot?.evidence.filter((e) => e.kind === kind).length ?? 0
  const photos = count('photo')
  const clips = count('video')
  return (
    <motion.button
      type="button"
      onClick={onPlay}
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.3, duration: 0.5, ease: EASE }}
      className="group mt-5 flex w-full items-center gap-4 rounded-tile border border-line bg-surface p-2.5 pr-4 text-left transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-ink hover:shadow-sticker"
    >
      <span className="relative h-[92px] w-[124px] shrink-0 overflow-hidden rounded-[14px] bg-[linear-gradient(180deg,var(--color-sky-soft),var(--color-bg))]">
        <IsoHouse model={model} size="mini" className="absolute inset-0" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[11.5px] font-bold text-muted">
          Demo visit <Tag tone="sun" className="px-1.5 py-0 text-[9.5px] tracking-[0.06em]">DEMO</Tag>
        </span>
        <b className="mt-0.5 block truncate font-display text-[19px] leading-tight font-extrabold tracking-[-0.02em]">
          Watch {shortName(site.name)} come together
        </b>
        <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">
          {photos > 0
            ? `${photos} photos${clips ? `, ${clips === 1 ? 'a clip' : `${clips} clips`}` : ''} and the conversation become a cited checklist.`
            : 'Photos, a clip and the conversation become a cited checklist.'}
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-btn bg-sun px-3.5 py-2.5 text-[13.5px] font-bold text-ink transition-transform group-hover:translate-x-0.5">
        <Play className="size-3.5 fill-current" aria-hidden /> {HTTP_MODE ? 'Open' : 'Replay'}
      </span>
    </motion.button>
  )
}
