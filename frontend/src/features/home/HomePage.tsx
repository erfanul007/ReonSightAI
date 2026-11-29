// S1 ask first: greeting, the drop-or-ask composer, site chips. A drop or question goes to the site the evidence
// names (matchSite); when nothing names one, the assistant asks once: an existing site, or a new visit (address only).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '@/api'
import { useCreateSite, useSites, useSnapshot } from '@/api/hooks'
import type { SiteSnapshot, SiteSummary } from '@/api/types'
import { Button, TextInput } from '@/components/ui'
import { Composer, pillState, X1_COPY, type PillTone } from '@/features/assistant'
import { buildHouseModel, IsoHouse } from '@/features/house'
import type { SiteHandoff } from '@/features/site/SitePage'
import { cn } from '@/lib/utils'
import { matchSite, streetOf, textOf } from './matchSite'

const greeting = (h = new Date().getHours()) => (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')
const shortName = (s: SiteSummary) => s.address.split(',')[0] || s.name

// `.st` tints per pill tone (start board: "1 blocker" coral, "Empty" sand).
const ST: Record<PillTone | 'empty', string> = {
  failed: 'bg-coral-soft text-coral-text',
  needs: 'bg-coral-soft text-coral-text',
  working: 'bg-sun-soft text-sun-text',
  'not-ready': 'bg-sun-soft text-sun-text',
  ready: 'bg-mint text-leaf',
  stale: 'bg-sand text-muted',
  start: 'bg-sand text-muted',
  empty: 'bg-sand text-muted',
}

/** The chip's verdict is the site's own top pill (one truth), except an empty site reads "Empty" as on the board. */
function verdict(s: SiteSnapshot): { tone: PillTone | 'empty'; label: string } {
  return s.evidence.length ? pillState(s) : { tone: 'empty', label: 'Empty' }
}

/** Mini house from the site's own snapshot (one request per site; few sites). Inert: the whole chip is the link. */
function SiteChip({ site }: { site: SiteSummary }) {
  const { data: snap, isError } = useSnapshot(site.id)
  const model = useMemo(() => snap && buildHouseModel(snap.entities, { findings: snap.findings }), [snap])
  const empty = !snap?.evidence.length
  const v = snap && verdict(snap)
  return (
    <li>
      <Link
        to={`/sites/${site.id}`}
        className="grid grid-cols-[110px_1fr] items-center gap-3 rounded-tile border border-line bg-surface p-3 transition hover:-translate-y-1 hover:border-ink motion-reduce:hover:translate-y-0"
      >
        <span
          inert
          className={cn('block rounded-2xl px-1.5 pt-2 pb-0.5 [&_figcaption]:hidden', empty ? 'bg-linear-to-b from-[#EEF0F0] to-[#F8F5EF] opacity-70 grayscale' : 'bg-linear-to-b from-[#DCEBFF] to-[#FFF3DA]')}
        >
          {model ? <IsoHouse model={model} compact /> : <span className="block aspect-[480/380]" />}
        </span>
        <span className="grid min-w-0 justify-items-start gap-1">
          <span className="flex flex-wrap items-center gap-1.5 font-display text-base leading-tight">
            {shortName(site)}
            {site.isDemo && <span className="rounded-md bg-ink px-2 py-0.5 font-sans text-[10.5px] font-bold tracking-normal text-sun">DEMO</span>}
          </span>
          {v ? (
            <span className={cn('max-w-full truncate rounded-full px-2.5 py-[3px] text-[11.5px] leading-[1.4] font-bold', ST[v.tone])}>{v.label}</span>
          ) : isError ? (
            <span className="text-[11.5px] font-bold text-coral-text">Can't load</span>
          ) : (
            <span className="h-5 w-20 rounded-full bg-sand motion-safe:animate-pulse" />
          )}
        </span>
      </Link>
    </li>
  )
}

type Pending = { ask?: string; files?: File[]; match?: SiteSummary; reason?: string; choosing?: boolean }

const MATCH_DELAY_MS = 2500

/** The assistant's one line under the composer: "Adding to …, Change", or "Which site is this for?". */
function Router({ pending, sites, onPick, onCancel }: {
  pending: Pending; sites: SiteSummary[]; onPick: (site: SiteSummary | 'new', address?: string) => void; onCancel: () => void
}) {
  const [choosing, setChoosing] = useState(!pending.match)
  const [address, setAddress] = useState('')
  const [newVisit, setNewVisit] = useState(false)
  const pickRef = useRef(onPick)
  useEffect(() => { pickRef.current = onPick })
  // a clear match goes ahead on its own unless Clara presses Change first
  useEffect(() => {
    if (choosing || !pending.match) return
    const match = pending.match
    const t = setTimeout(() => pickRef.current(match), MATCH_DELAY_MS)
    return () => clearTimeout(t)
  }, [choosing, pending.match])
  const what = pending.files?.length ? `${pending.files.length === 1 ? 'this file' : `these ${pending.files.length} files`}` : 'your question'

  return (
    <section aria-label="Assistant" aria-live="polite" className="mt-3 grid gap-3 rounded-card bg-ink p-4 text-left text-sm text-on-ink">
      {!choosing && pending.match ? (
        <p className="flex flex-wrap items-center gap-2">
          <span aria-hidden className="grid size-6 place-items-center rounded-lg bg-sun text-xs text-ink">☀</span>
          Adding {what} to <b className="text-white">{streetOf(pending.match)}</b> — {pending.reason}.
          <Button variant="link" className="text-sage" onClick={() => setChoosing(true)}>Not right? Change</Button>
        </p>
      ) : newVisit ? (
        <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); if (address.trim()) onPick('new', address.trim()) }}>
          <label htmlFor="visit-address" className="font-semibold text-white">What's the address of this visit?</label>
          <div className="flex gap-2">
            <TextInput id="visit-address" autoFocus value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street and number, town" className="flex-1" />
            <Button type="submit" variant="sun" disabled={!address.trim()}>Start the visit</Button>
          </div>
        </form>
      ) : (
        <div className="grid gap-2">
          <p className="font-semibold text-white">
            {pending.match ? 'Which site is this for?' : `Nothing in ${what} names a site. Which one is it for?`}
          </p>
          <div className="flex flex-wrap gap-2">
            {sites.map((s) => (
              <Button key={s.id} variant="secondary" onClick={() => onPick(s)}>{streetOf(s)}</Button>
            ))}
            {pending.files?.length ? <Button variant="sun" onClick={() => setNewVisit(true)}>New visit</Button> : null}
            <Button variant="link" className="text-sage" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  )
}

export function HomePage() {
  const sites = useSites()
  const navigate = useNavigate()
  const create = useCreateSite()
  const [pending, setPending] = useState<Pending | null>(null)
  const list = sites.data ?? []

  async function route(input: { ask?: string; files?: File[] }) {
    setVoice(null)
    const fromFiles = input.files ? await textOf(input.files) : { text: '', from: null }
    const byAsk = input.ask ? matchSite(input.ask, list) : null
    const byFiles = fromFiles.text ? matchSite(fromFiles.text, list) : null
    const match = byAsk ?? byFiles ?? undefined
    const reason = byAsk ? 'your message names it' : `${fromFiles.from} names it`
    setPending({ ...input, match, reason })
  }

  // A spoken question is heard, then routed like a typed one.
  // shortcut: transcription is a per-site route and the audio is discarded (D46), so home borrows the first site; add a site-less route when an installer with no site yet must be able to speak.
  const [voice, setVoice] = useState<'hearing' | 'failed' | null>(null)
  async function hear(audio: File) {
    setVoice('hearing')
    try {
      await route({ ask: await api.transcribeQuestion(list[0].id, audio) })
    } catch {
      setVoice('failed')
    }
  }

  const pick = (site: SiteSummary | 'new', address?: string) => {
    const handoff: SiteHandoff = { ask: pending?.ask, files: pending?.files }
    if (site !== 'new') return navigate(`/sites/${site.id}`, { state: handoff })
    create.mutate({ name: address!, address: address! }, {
      onSuccess: (created) => navigate(`/sites/${created.id}`, { state: handoff }),
    })
  }

  return (
    <main className="grid min-h-full w-full grid-rows-[1fr_auto] gap-4 p-4">
      <section className="mx-auto grid w-full max-w-[780px] content-center text-center">
        <h1 className="font-display text-[34px] leading-none sm:text-[54px] tracking-[-0.04em]">{greeting()}, Clara.<br />What did you see today?</h1>
        <p className="mt-3.5 mb-[26px] text-base text-muted">Drop a visit in any order. I'll sort it, fill the checklist and only ask what needs you.</p>
        <Composer
          variant="drop"
          className="text-left"
          pending={sites.isPending || create.isPending || voice === 'hearing'}
          onSend={(ask) => void route({ ask })}
          onFiles={(files) => void route({ files })}
          onVoice={list[0] ? (audio) => void hear(audio) : undefined}
          placeholder={voice === 'hearing' ? X1_COPY.hearing : list[0] ? `Or ask: "What's open at ${shortName(list[0])}?"` : 'Or ask a question'}
        />
        {voice === 'failed' && <p role="alert" className="mt-2 text-sm text-coral-text">{X1_COPY.voiceNotHeard}</p>}
        {!pending && list[0] && (
          <ul aria-label="Try asking" className="mt-3 flex flex-wrap justify-center gap-2">
            {[`What blocks planning at ${shortName(list[0])}?`, `What's still open at ${shortName(list[0])}?`, `What should I ask the homeowner at ${shortName(list[0])}?`].map((ask) => (
              <li key={ask}>
                <button type="button" onClick={() => void route({ ask })}
                  className="min-h-9 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-ink transition hover:-translate-y-0.5 hover:border-ink motion-reduce:hover:translate-y-0">
                  {ask}
                </button>
              </li>
            ))}
          </ul>
        )}
        {pending && (
          <Router key={JSON.stringify([pending.ask, pending.files?.map((f) => f.name)])} pending={pending} sites={list}
            onPick={pick} onCancel={() => setPending(null)} />
        )}
        {create.isError && <p role="alert" className="mt-2 text-sm text-coral-text">I couldn't start the visit. Nothing was uploaded. Try again.</p>}
      </section>
      <section aria-labelledby="sites-heading">
        <h2 id="sites-heading" className="mb-2 text-xs font-semibold text-muted">Your sites</h2>
        {sites.isPending ? (
          <ul aria-busy="true" aria-label="Loading sites" className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1].map((i) => <li key={i} className="h-[98px] motion-safe:animate-pulse rounded-tile bg-sand" />)}
          </ul>
        ) : sites.isError ? (
          <p role="alert" className="flex items-center gap-3 text-sm">
            API offline. Your sites can't be loaded right now.
            <Button onClick={() => void sites.refetch()}>Try again</Button>
          </p>
        ) : list.length === 0 ? (
          <p className="text-sm text-muted">No sites yet</p>
        ) : (
          <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">{list.map((s) => <SiteChip key={s.id} site={s} />)}</ul>
        )}
      </section>
    </main>
  )
}
