// The pitch as slides inside the app, so it uses the real tokens, fonts, bots and status chips (UI_UX §2).
// Keys: → / Space next, ← back, Home / End, F fullscreen. A click on the stage also goes forward.
// Screenshots in public/deck are real runs on the challenge dataset (Birkenallee 3, Ahornweg 2), not mock data.
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Camera, Check, ChevronLeft, ChevronRight, Hand, Quote, ShieldQuestion, X } from 'lucide-react'
import { Link } from 'react-router'
import { Logo, LogoMark, StatusChip, type ChipStatus } from '@/components/ui'
import { Bot } from '@/features/bots/Bot'
import { cn } from '@/lib/utils'
import { advance, hoursSavedPerMonth, type Pos } from './deck'

const W = 1280
const H = 720
const EASE = [0.16, 1, 0.3, 1] as const
// The static build (vite.pitch.config.ts → docs/pitch) has base './': assets sit beside the page and there is no app to link to.
const STATIC = import.meta.env.BASE_URL === './'
const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`
// Challenge dataset photos, as used in the test visits (evaluation/scripts/build_visits.py).
const PHOTO = { cabinet: '1l7ird1l7ird1l7i', asbestos: 'j2dsl7j2dsl7j2ds', box: 'g9h527g9h527g9h5' }

/** Fades and lifts in when `on`; stays in the layout while hidden so nothing jumps. */
function R({ on = true, delay = 0, x = 0, y = 18, className, children }: { on?: boolean; delay?: number; x?: number; y?: number; className?: string; children: ReactNode }) {
  return (
    <motion.div className={className} aria-hidden={!on || undefined} initial={{ opacity: 0, x, y }}
      animate={on ? { opacity: 1, x: 0, y: 0 } : { opacity: 0, x, y }} transition={{ duration: 0.55, ease: EASE, delay: on ? delay : 0 }}>
      {children}
    </motion.div>
  )
}

const Kicker = ({ children, ink }: { children: ReactNode; ink?: boolean }) => (
  <p className={cn('mb-4 text-[13px] font-bold tracking-[.14em] uppercase', ink ? 'text-sun' : 'text-sun-text')}>{children}</p>
)
const Title = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h1 className={cn('font-display text-[58px] leading-[1.02] tracking-[-0.035em]', className)}>{children}</h1>
)
const Shot = ({ id, alt, className }: { id: string; alt: string; className?: string }) => (
  <img src={asset(`dataset/Hackathon Images/Gemini_Generated_Image_${id}.jpeg`)} alt={alt} draggable={false} className={cn('size-full object-cover', className)} />
)

/** A real app screenshot in a small window frame. */
function Frame({ src, alt, label, className }: { src: string; alt: string; label: string; className?: string }) {
  return (
    <figure className={cn('overflow-hidden rounded-[20px] border-2 border-ink bg-surface shadow-sticker', className)}>
      <figcaption className="flex items-center gap-1.5 border-b-2 border-ink bg-sand px-3.5 py-2">
        {['bg-coral', 'bg-sun', 'bg-leaf'].map((c) => <i key={c} aria-hidden className={cn('size-2.5 rounded-full border border-ink', c)} />)}
        <span className="ml-2 font-mono text-[11px] font-semibold text-muted">{label}</span>
        <span className="ml-auto rounded-full bg-mint px-2 py-0.5 text-[10.5px] font-bold tracking-[.04em] text-leaf">REAL RUN</span>
      </figcaption>
      <img src={asset(`deck/${src}`)} alt={alt} draggable={false} className="block w-full" />
    </figure>
  )
}

/** One of the app's sun bots (features/bots), dropped in with its callsign and an optional line. */
function Crew({ name, say, size = 1.5, working, delay = 0, className }: { name: string; say?: string; size?: number; working?: boolean; delay?: number; className?: string }) {
  return (
    <motion.span initial={{ opacity: 0, y: -34 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', duration: 0.7, bounce: 0.5, delay }} className={cn('inline-flex flex-col items-start', className)}>
      {say && (
        <span className="mb-1 rounded-[12px_12px_12px_3px] bg-ink px-2.5 py-1 text-[12.5px] font-semibold whitespace-nowrap text-on-ink shadow-[0_0_0_1.5px_var(--color-sun)]">
          <b className="mr-1.5 text-sun">{name}</b>{say}
        </span>
      )}
      <span className="bot block" data-state={working ? 'working' : 'idle'} role="img" aria-label={`${name}, a helper bot`} style={{ width: 42 * size, height: 42 * size }}>
        <span className="block origin-top-left" style={{ transform: `scale(${size})` }}><Bot /></span>
      </span>
    </motion.span>
  )
}

// ---------- 1 · title

function TitleSlide() {
  return (
    <div className="grid h-full grid-cols-[0.82fr_1.18fr] items-center gap-12">
      <div>
        <R><Logo className="mb-10 origin-left scale-125" /></R>
        <R delay={0.12}><Title className="text-[88px]">Visit once.<br /><span className="text-leaf">Plan right.</span></Title></R>
        <R delay={0.28}><p className="mt-7 max-w-[430px] text-[22px] leading-snug text-muted">The site-visit copilot for solar, storage and heat pump installers.</p></R>
        <R delay={0.42}><p className="mt-9 inline-block rounded-full border border-line bg-surface px-4 py-2 text-[13px] font-semibold">Reonic track · Big Berlin Hack 2026</p></R>
      </div>
      <R delay={0.3} x={40} y={0} className="relative pt-[70px]">
        <Crew name="Link" say="259 facts into one house" delay={1.1} className="absolute top-0 left-8" />
        <Crew name="Doubt" say="16 items block planning" working delay={1.5} className="absolute top-0 right-24" />
        <Frame src="report.jpg" alt="The report for Birkenallee 3: a schematic house with flagged components and the verdict 'Not yet'" label="Birkenallee 3 · the report" className="rotate-1" />
      </R>
    </div>
  )
}

// ---------- 2 · the pain

function Stamp({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.span initial={{ scale: 2.2, opacity: 0, rotate: -14 }} animate={{ scale: 1, opacity: 1, rotate: -6 }} transition={{ type: 'spring', duration: 0.6, bounce: 0.35, delay: 0.55 }}
      className={cn('absolute rounded-[10px] border-[3px] border-coral bg-ink/85 px-4 py-2 font-display text-[21px] tracking-[-0.01em] text-coral uppercase', className)}>
      {children}
    </motion.span>
  )
}

function PainSlide({ step }: { step: number }) {
  return (
    <div className="flex h-full flex-col">
      <R><Kicker ink>Installation day</Kicker></R>
      <R delay={0.1}><Title className="text-bg">The visit happened.<br />Nobody caught it.</Title></R>
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-2 gap-9">
        <R delay={0.25} className="relative -rotate-1 overflow-hidden rounded-panel border-2 border-on-ink/20">
          <Shot id={PHOTO.cabinet} alt="An old meter cabinet with screw-in fuses" />
          <Stamp className="bottom-6 left-6">Found on installation day</Stamp>
          <p className="absolute top-5 left-5 rounded-full bg-ink px-3.5 py-1.5 text-[14px] font-semibold text-on-ink">Outdated meter cabinet</p>
        </R>
        <R on={step >= 1} className="relative rotate-1 overflow-hidden rounded-panel border-2 border-on-ink/20">
          {step >= 1 && <Stamp className="right-6 bottom-6">Found with the scaffold up</Stamp>}
          <Shot id={PHOTO.asbestos} alt="A corrugated fibre-cement roof" />
          <p className="absolute top-5 left-5 rounded-full bg-ink px-3.5 py-1.5 text-[14px] font-semibold text-on-ink">Possible asbestos roof</p>
        </R>
      </div>
      <R on={step >= 2} className="mt-5 flex items-baseline gap-4 text-[20px] font-semibold text-on-ink">
        <span className="font-display text-[46px] leading-none tracking-[-0.03em] text-sun">55</span>
        <span>checklist fields, typed by hand after every visit. <span className="text-sage">The costly ones are the easy ones to miss.</span></span>
      </R>
    </div>
  )
}

// ---------- 3 · the idea

const STATUSES: ChipStatus[] = ['filled', 'missing', 'conflict', 'needs_human']

function IdeaSlide() {
  const rows = [
    { icon: Quote, title: 'It proves every answer', body: <>The photo, the video second or the exact sentence. One click away.</> },
    { icon: ShieldQuestion, title: 'It doubts itself', body: <><span className="mb-1.5 flex flex-wrap gap-1.5">{STATUSES.map((s) => <StatusChip key={s} status={s} />)}</span>Unsure never becomes an answer.</> },
    { icon: Hand, title: 'You stay in charge', body: <>Accept, correct or reject. An open critical risk blocks the handover.</> },
  ]
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>The idea</Kicker></R>
      <R delay={0.1}><Title className="text-[52px]">Not autofill. A copilot that knows<br />what it <span className="text-leaf">doesn't know.</span></Title></R>
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-[0.78fr_1.22fr] gap-10">
        <ul className="space-y-5">
          {rows.map(({ icon: Icon, title, body }, i) => (
            <motion.li key={title} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, ease: EASE, delay: 0.35 + i * 0.3 }} className="flex gap-4">
              <span className="grid size-[54px] shrink-0 place-items-center rounded-[16px] border-2 border-ink bg-sun shadow-[0_4px_0_0_#10241c]"><Icon aria-hidden className="size-7" strokeWidth={2.25} /></span>
              <div>
                <p className="font-display text-[25px] leading-tight tracking-[-0.02em]">{title}</p>
                <div className="mt-1 text-[15.5px] leading-snug text-muted">{body}</div>
              </div>
            </motion.li>
          ))}
        </ul>
        <R delay={0.5} x={40} y={0} className="relative pt-[66px]">
          <Crew name="Doubt" say="This one needs you" working delay={1.3} className="absolute top-0 left-[44%]" />
          <Frame src="question.jpg" alt="The copilot shows the meter cabinet photo next to its reasoning: screw-in fuses, no free space, replacement likely needed" label="Ahornweg 2 · one question at a time" />
          <div className="mt-4 flex items-center gap-4 rounded-tile bg-ink px-5 py-3.5 text-on-ink">
            <StatusChip status="needs_human" className="px-3 py-1 text-[13px]" />
            <p className="text-[17px] font-semibold">Meter cabinet replacement likely required</p>
            <p className="ml-auto text-[13.5px] text-sage">from one photo</p>
          </div>
        </R>
      </div>
    </div>
  )
}

// ---------- 4 · closing the gap

const VONAGE = 'M9.279 11.617l-4.54-10.07H0l6.797 15.296a.084.084 0 0 0 .153 0zm9.898-10.07s-6.148 13.868-6.917 15.565c-1.838 4.056-3.2 5.07-4.588 5.289a.026.026 0 0 0 .004.052h4.34c1.911 0 3.219-1.285 5.06-5.341C17.72 15.694 24 1.547 24 1.547z'
const GEMINI = 'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81'
/** Brand marks from Simple Icons (CC0). Partners without a mark there show their name only. */
const Mark = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className="size-[18px] shrink-0"><path d={d} /></svg>

function GapSlide({ step }: { step: number }) {
  return (
    <div className="grid h-full grid-cols-[1fr_410px] gap-14">
      <div className="flex flex-col">
        <R><Kicker ink>No second trip</Kicker></R>
        <R delay={0.1}><Title className="text-bg">A missing photo is a <span className="text-sun">text message.</span></Title></R>
        <R delay={0.25} className="mt-9">
          <div className="flex items-center gap-5 rounded-tile bg-surface px-6 py-5 text-ink">
            <div className="grid size-[92px] shrink-0 place-items-center overflow-hidden rounded-card border-2 border-dashed border-stone bg-sand">
              {step >= 1
                ? <motion.div initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', duration: 0.6, bounce: 0.4, delay: 0.2 }} className="size-full"><Shot id={PHOTO.box} alt="The house connection box" /></motion.div>
                : <Camera aria-hidden className="size-8 text-stone" />}
            </div>
            <div className="flex-1">
              <p className="text-[13px] font-semibold text-muted">Checklist photo slot</p>
              <p className="text-[21px] font-semibold">House connection box</p>
            </div>
            <StatusChip key={step >= 1 ? 'f' : 'm'} status={step >= 1 ? 'filled' : 'missing'} className="px-3.5 py-1.5 text-[14px]" />
          </div>
        </R>
        <R on={step >= 1} className="mt-5 text-[18px] text-sage">The homeowner sends it. The consultant accepts it. The checklist updates.</R>
        <R delay={0.4} className="mt-auto flex gap-3 text-[14px] font-semibold text-on-ink">
          <span className="flex items-center gap-2 rounded-full border border-ink-line px-4 py-2"><Mark d={VONAGE} />SMS by Vonage</span>
          <span className="rounded-full border border-ink-line px-4 py-2">Nothing goes out until the consultant approves</span>
        </R>
      </div>
      <R delay={0.3} x={40} y={0} className="relative self-center pt-[62px]">
        <Crew name="Echo" say="Drafted from what is still open" delay={1.1} className="absolute top-0 left-[38%]" />
        <Frame src="sms.jpg" alt="The copilot's SMS draft to the homeowner, asking for a photo of the roof sheets, with an Approve and send button" label="Birkenallee 3 · SMS draft" />
      </R>
    </div>
  )
}

// ---------- 5 · the crew: agent workflow, knowledge graph, A2UI (AGENT_WORKFLOWS §2, §3)

const STATIONS: { bots: string[]; role: string; note: string }[] = [
  { bots: ['Sort'], role: 'Intake', note: 'Neutral IDs. Filenames are never read.' },
  { bots: ['Scout'], role: 'Scope planner', note: 'Decides what this visit must prove.' },
  { bots: ['Lens', 'Echo'], role: 'Investigators', note: 'One call per photo, clip and transcript chunk.' },
  { bots: ['Link'], role: 'Knowledge graph', note: 'Facts become components of one house.' },
  { bots: ['Tick'], role: 'Analyst', note: 'Answers each checklist segment, with citations.' },
  { bots: ['Doubt'], role: 'Skeptic', note: 'Re-reads the original evidence. Rejects weak claims.' },
  { bots: ['Rig'], role: 'Publisher', note: 'Code validates. One transaction.' },
]
const ALLIES = [
  { name: 'Gemini', d: GEMINI, job: 'eyes and brain' },
  { name: 'Gradium', job: 'voice notes' },
  { name: 'Vonage', d: VONAGE, job: 'homeowner SMS' },
  { name: 'Tavily', job: 'equipment look-up' },
]

function GraphMini() {
  const node = 'stroke-ink [stroke-width:1.5]'
  return (
    <svg viewBox="0 0 300 74" className="h-[74px] w-full" role="img" aria-label="Two sources point at one component; one of them disagrees and the claim is kept as a conflict">
      {[['M48 18 L138 37', 'var(--color-sage)', ''], ['M48 58 L138 37', 'var(--color-coral)', '4 4'], ['M162 37 L250 37', 'var(--color-sun)', '']].map(([d, stroke, dash], i) => (
        <motion.path key={d} d={d} fill="none" stroke={stroke} strokeWidth={2.5} strokeDasharray={dash || undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 + i * 0.25 }} />
      ))}
      <circle cx={36} cy={18} r={11} className={cn(node, 'fill-sky')} /><text x={54} y={12} fontSize={9.5} className="fill-on-ink font-mono">photo-01 · seen</text>
      <circle cx={36} cy={58} r={11} className={cn(node, 'fill-coral')} /><text x={54} y={72} fontSize={9.5} className="fill-on-ink font-mono">10:53 · said</text>
      <circle cx={150} cy={37} r={14} className={cn(node, 'fill-sun')} /><text x={170} y={27} fontSize={9.5} className="fill-on-ink font-mono">meter cabinet</text>
      <rect x={250} y={25} width={44} height={24} rx={7} className={cn(node, 'fill-leaf')} /><text x={272} y={41} fontSize={9.5} textAnchor="middle" className="fill-surface font-mono">item</text>
    </svg>
  )
}

function CrewSlide({ step }: { step: number }) {
  const panel = 'rounded-tile border border-ink-line bg-white/5 px-5 py-4'
  const head = 'mb-2 font-mono text-[11.5px] font-semibold tracking-[.12em] text-sun uppercase'
  return (
    <div className="flex h-full flex-col text-on-ink">
      <R><Kicker ink>Mission briefing · under the hood</Kicker></R>
      <R delay={0.1}><Title className="text-[48px] text-bg">No giant prompt. <span className="text-sun">A crew with orders.</span></Title></R>
      <div className="relative mt-6 grid grid-cols-7 gap-2">
        <svg aria-hidden viewBox="0 0 1000 4" preserveAspectRatio="none" className="absolute top-[34px] right-[6%] left-[6%] h-1 w-[88%]">
          <motion.path d="M0 2h1000" stroke="var(--color-sun)" strokeWidth={3} strokeDasharray="3 9" strokeLinecap="round" initial={{ pathLength: 0, opacity: 0.6 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8, delay: 0.3, ease: 'easeInOut' }} />
        </svg>
        {STATIONS.map(({ bots, role, note }, i) => (
          <div key={role} className="relative text-center">
            <div className="flex h-[58px] justify-center gap-0.5">
              {bots.map((b, k) => <Crew key={b} name={b} size={1.3} working delay={0.35 + (i + k * 0.4) * 0.2} />)}
            </div>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 + i * 0.2 }}>
              <p className="mt-2 font-mono text-[11.5px] font-semibold tracking-[.12em] text-sun uppercase">{bots.join(' + ')}</p>
              <p className="mt-0.5 text-[15px] font-semibold">{role}</p>
              <p className="mx-auto mt-0.5 max-w-[150px] text-[12px] leading-snug text-sage">{note}</p>
            </motion.div>
          </div>
        ))}
      </div>
      <R on={step >= 1} className="mt-5 grid grid-cols-3 gap-4">
        <div className={panel}>
          <p className={head}>Intel · knowledge graph</p>
          <GraphMini />
          <p className="mt-1.5 text-[13px] leading-snug text-sage">Evidence, claims and components per site. A walk of 1 to 2 hops feeds each answer. <span className="text-on-ink">Competing claims are kept, never merged away.</span></p>
        </div>
        <div className={panel}>
          <p className={head}>Rules of engagement</p>
          <ul className="space-y-1.5 text-[14px] leading-snug">
            {['The model proposes. Code decides.', 'Typed contracts: option IDs and exact quotes are checked', 'A Skeptic verdict, then one repair round at most', 'A fix re-runs only the segments it touches', 'Tests drive the real loop with a scripted fake model'].map((t) => (
              <li key={t} className="flex gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-sun" strokeWidth={3} />{t}</li>
            ))}
          </ul>
        </div>
        <div className={panel}>
          <p className={head}>Comms · A2UI</p>
          <p className="text-[14px] leading-snug">Open questions reach the consultant as A2UI v0.9 controls, generated per question.</p>
          <p className="mt-2.5 flex flex-wrap gap-1.5 text-[12.5px] font-semibold">
            {['Choice', 'Measurement', 'Photo', "I don't know"].map((t) => <span key={t} className="rounded-full border border-sage px-2.5 py-1">{t}</span>)}
          </p>
          <p className="mt-2.5 text-[13px] leading-snug text-sage">Live progress streams as events. <span className="text-on-ink">A human decision is never overwritten.</span></p>
        </div>
      </R>
      <R on={step >= 2} className="mt-auto flex items-center gap-2.5">
        <p className="mr-1 font-mono text-[11.5px] font-semibold tracking-[.12em] text-sun uppercase">Allies</p>
        {ALLIES.map(({ name, d, job }) => (
          <span key={name} className="flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-[13.5px] whitespace-nowrap">
            {d && <Mark d={d} />}<b className="font-semibold">{name}</b><span className="text-sage">{job}</span>
          </span>
        ))}
        <span className="ml-auto font-mono text-[11px] whitespace-nowrap text-sage">LangGraph · Pydantic · PostgreSQL · NetworkX</span>
      </R>
    </div>
  )
}

const Sticker = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn('rounded-tile border-2 border-ink bg-surface shadow-sticker', className)}>{children}</div>
)

// ---------- 6 · proof (docs/evaluation.md, measured 2026-11-28)

function Bar({ label, n, of, on, tone, delay }: { label: string; n: number; of: number; on: boolean; tone: string; delay: number }) {
  return (
    <div className="flex items-center gap-4">
      <p className="w-[124px] shrink-0 text-[15px] font-semibold text-muted">{label}</p>
      <div className="h-8 flex-1 overflow-hidden rounded-full border-2 border-ink bg-surface">
        <motion.div className={cn('h-full rounded-full', tone)} initial={{ width: 0 }} animate={{ width: on ? `${(n / of) * 100}%` : 0 }} transition={{ duration: 0.9, ease: EASE, delay }} />
      </div>
      <p className="tabular w-16 shrink-0 font-display text-[26px] tracking-[-0.02em]">{n}<span className="text-stone">/{of}</span></p>
    </div>
  )
}

function ProofSlide({ step }: { step: number }) {
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>How we know it works</Kicker></R>
      <R delay={0.1}><Title>Same model. Same three visits.</Title></R>
      <div className="mt-6 grid grid-cols-[1.35fr_1fr] gap-8">
        <R delay={0.25}>
          <Sticker className="px-7 py-5">
            <p className="mb-3 text-[17px] font-semibold">Critical risks flagged</p>
            <div className="space-y-3">
              <Bar label="Our pipeline" n={4} of={4} on tone="bg-leaf" delay={0.5} />
              <Bar label="One big prompt" n={0} of={4} on tone="bg-stone" delay={0.5} />
            </div>
            <p className="mt-4 mb-3 text-[17px] font-semibold">All expected flags</p>
            <div className="space-y-3">
              <Bar label="Our pipeline" n={7} of={7} on tone="bg-leaf" delay={0.8} />
              <Bar label="One big prompt" n={0} of={7} on tone="bg-stone" delay={0.8} />
            </div>
          </Sticker>
        </R>
        <div className="grid gap-5">
          <R delay={0.4} x={30} y={0}>
            <div className="rounded-tile bg-ink px-7 py-5 text-on-ink">
              <p className="tabular font-display text-[50px] leading-none tracking-[-0.03em] text-sun">1,448<span className="text-[28px] text-sage"> / 1,448</span></p>
              <p className="mt-2 text-[16px] font-semibold">citations lead to a real source</p>
            </div>
          </R>
          <R delay={0.55} x={30} y={0}>
            <div className="rounded-tile bg-ink px-7 py-5 text-on-ink">
              <p className="font-display text-[50px] leading-none tracking-[-0.03em] text-sun">0</p>
              <p className="mt-2 text-[16px] font-semibold">critical claims without evidence</p>
            </div>
          </R>
        </div>
      </div>
      <R on={step >= 1} className="mt-5">
        <div className="flex items-center gap-7 rounded-tile border-2 border-dashed border-coral bg-coral-soft px-7 py-3">
          <p className="w-[150px] shrink-0 font-display text-[21px] leading-tight tracking-[-0.02em] text-coral-text">Where it still misses</p>
          <div className="flex flex-1 items-end gap-5">
            {[['Clear house', 94], ['High-risk house', 77], ['Conflicts and gaps', 80]].map(([name, pct], i) => (
              <div key={name} className="flex-1">
                <p className="text-[13px] font-semibold text-ink-2">{name}</p>
                <div className="relative mt-1.5 h-5 rounded-full bg-surface">
                  <motion.div className={cn('h-full rounded-full', (pct as number) >= 90 ? 'bg-leaf' : 'bg-coral')} initial={false} animate={{ width: step >= 1 ? `${pct}%` : 0 }} transition={{ duration: 0.8, ease: EASE, delay: 0.2 + i * 0.12 }} />
                  <i aria-hidden className="absolute -top-1 left-[90%] h-7 w-0.5 bg-ink" />
                </div>
                <p className="tabular mt-1 text-[14px] font-bold">{pct}% answers right</p>
              </div>
            ))}
          </div>
          <p className="w-[170px] shrink-0 text-[13.5px] leading-snug font-semibold text-ink-2">Target 90%.<br />1 or 2 photos per visit in the wrong slot.<br />11 to 20 min per visit.</p>
        </div>
      </R>
      <p className="mt-auto pt-2 text-[12px] text-muted">Three fictional test visits with answers written first, one run each, measured 28 Nov. The one-prompt baseline is scored only on flags in a form the scorer recognises.</p>
    </div>
  )
}

// ---------- 7 · business impact (the presenter's own numbers; nothing here is measured)

const REVIEW_MIN = 10
const AVOIDED_SHARE = 0.5

function Slider({ label, unit, value, min, max, step = 1, onChange }: { label: string; unit: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[16px] font-semibold">
        {label}
        <span className="tabular font-display text-[26px] tracking-[-0.02em]">{value}<span className="ml-1 font-sans text-[14px] font-semibold tracking-normal text-muted">{unit}</span></span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1.5 h-2 w-full cursor-pointer accent-leaf" />
    </label>
  )
}

function ImpactSlide() {
  const [visits, setVisits] = useState(40)
  const [checklistMin, setChecklistMin] = useState(45)
  const [secondVisitPct, setSecondVisitPct] = useState(15)
  const [secondVisitHours, setSecondVisitHours] = useState(3)
  const r = hoursSavedPerMonth({ visits, checklistMin, reviewMin: REVIEW_MIN, secondVisitPct, secondVisitHours, avoidedShare: AVOIDED_SHARE })
  const total = Math.round(r.total)
  const share = r.total ? (r.paperwork / r.total) * 100 : 0
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>Value for installers</Kicker></R>
      <R delay={0.1}><Title>What an installer gets back.</Title></R>
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-[1fr_1.05fr] gap-8">
        <R delay={0.25}>
          <Sticker className="space-y-4 px-7 py-6">
            <p className="text-[13px] font-bold tracking-[.1em] text-sun-text uppercase">Drag to your own numbers</p>
            <Slider label="Site visits" unit="/ month" value={visits} min={5} max={200} step={5} onChange={setVisits} />
            <Slider label="Checklist by hand" unit="min / visit" value={checklistMin} min={10} max={120} step={5} onChange={setChecklistMin} />
            <Slider label="Visits needing a second trip" unit="%" value={secondVisitPct} min={0} max={50} onChange={setSecondVisitPct} />
            <Slider label="One second trip costs" unit="hours" value={secondVisitHours} min={1} max={8} step={0.5} onChange={setSecondVisitHours} />
          </Sticker>
        </R>
        <R delay={0.4} x={30} y={0}>
          <div className="flex h-full flex-col rounded-panel bg-ink px-8 py-7 text-on-ink">
            <p className="text-[16px] font-semibold text-sage">Hours back, every month</p>
            <p className="tabular mt-1 font-display text-[124px] leading-none tracking-[-0.04em] text-sun">
              <motion.span key={total} initial={{ opacity: 0.4, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="inline-block">{total}</motion.span>
              <span className="ml-2 text-[40px] text-on-ink">h</span>
            </p>
            <p className="mt-1 text-[19px] font-semibold">about {(r.total / 8).toFixed(1)} working days</p>
            <div className="mt-6 flex h-5 overflow-hidden rounded-full bg-ink-line" role="img" aria-label={`${Math.round(r.paperwork)} hours less paperwork, ${Math.round(r.trips)} hours of avoided second trips`}>
              <motion.div className="bg-sun" animate={{ width: `${share}%` }} transition={{ duration: 0.3 }} />
              <motion.div className="bg-leaf" animate={{ width: `${r.total ? 100 - share : 0}%` }} transition={{ duration: 0.3 }} />
            </div>
            <div className="mt-3 flex justify-between text-[15px] font-semibold">
              <span className="flex items-center gap-2"><i aria-hidden className="size-3 rounded-full bg-sun" />{Math.round(r.paperwork)} h less paperwork</span>
              <span className="flex items-center gap-2"><i aria-hidden className="size-3 rounded-full bg-leaf" />{Math.round(r.trips)} h of second trips avoided</span>
            </div>
            <p className="mt-auto pt-4 text-[13px] leading-snug text-sage">An illustration, not a measurement. Assumes a {REVIEW_MIN} minute review instead of typing, and half of second trips avoided. Surprises on installation day come on top.</p>
          </div>
        </R>
      </div>
    </div>
  )
}

// ---------- 8 · close

function CloseSlide() {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <motion.div initial={{ scale: 0.3, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', duration: 0.9, bounce: 0.5 }} className="mb-7 w-fit rounded-[30px] shadow-[0_8px_0_0_var(--color-sun)]">
        <LogoMark className="size-[104px]" />
      </motion.div>
      <R delay={0.2}><Title className="text-[96px]">Visit once. <span className="text-leaf">Plan right.</span></Title></R>
      <R delay={0.4}><p className="mt-5 text-[23px] text-muted">Fewer second trips. Fewer surprises on installation day. Less paperwork.</p></R>
      <R delay={0.55}><p className="mt-2 text-[16px] font-semibold text-sun-text">Built on Reonic's own checklist blocks and option IDs.</p></R>
      <div className="mt-8 flex items-end gap-3">
        {['Sort', 'Scout', 'Lens', 'Echo', 'Link', 'Tick', 'Doubt', 'Rig'].map((b, i) => <Crew key={b} name={b} size={1.25} delay={0.8 + i * 0.09} />)}
      </div>
      <p className="mt-1.5 font-mono text-[11.5px] font-semibold tracking-[.14em] text-muted uppercase">The crew, reporting for duty</p>
      {!STATIC && (
        <R delay={1.5}>
          <Link to="/" className="mt-6 inline-flex items-center gap-3 rounded-full border-2 border-ink bg-sun px-7 py-3 font-display text-[21px] tracking-[-0.02em] shadow-sticker transition hover:-translate-y-0.5 motion-reduce:hover:translate-y-0">
            Open a visit<ArrowRight aria-hidden className="size-6" strokeWidth={2.5} />
          </Link>
        </R>
      )}
    </div>
  )
}

// ---------- the deck

type SlideDef = { id: string; tone: 'light' | 'ink'; steps: number; render: (step: number) => ReactNode }
const SLIDES: SlideDef[] = [
  { id: 'Title', tone: 'light', steps: 0, render: () => <TitleSlide /> },
  { id: 'The problem', tone: 'ink', steps: 2, render: (s) => <PainSlide step={s} /> },
  { id: 'The idea', tone: 'light', steps: 0, render: () => <IdeaSlide /> },
  { id: 'No second trip', tone: 'ink', steps: 1, render: (s) => <GapSlide step={s} /> },
  { id: 'The crew', tone: 'ink', steps: 2, render: (s) => <CrewSlide step={s} /> },
  { id: 'Proof', tone: 'light', steps: 1, render: (s) => <ProofSlide step={s} /> },
  { id: 'Value', tone: 'light', steps: 0, render: () => <ImpactSlide /> },
  { id: 'Close', tone: 'light', steps: 0, render: () => <CloseSlide /> },
]
const STEPS = SLIDES.map((s) => s.steps)
const fit = () => Math.min(window.innerWidth / W, window.innerHeight / H)
const fromHash = (): Pos => ({ i: Math.min(SLIDES.length - 1, Math.max(0, (Number(window.location.hash.slice(1)) || 1) - 1)), step: 0 })

export function PitchPage() {
  const [scale, setScale] = useState(fit)
  const [{ pos, dir }, setState] = useState(() => ({ pos: fromHash(), dir: 1 as 1 | -1 }))
  const go = (d: 1 | -1) => setState((s) => ({ pos: advance(s.pos, d, STEPS), dir: d }))
  const jump = (i: number) => setState((s) => ({ pos: { i, step: 0 }, dir: i >= s.pos.i ? 1 : -1 }))

  useEffect(() => {
    const onResize = () => setScale(fit())
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return // the value sliders own their arrow keys
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); go(1) }
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go(-1) }
      else if (e.key === 'Home') jump(0)
      else if (e.key === 'End') jump(SLIDES.length - 1)
      else if (e.key === 'f') void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
    }
    window.addEventListener('resize', onResize)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('resize', onResize); window.removeEventListener('keydown', onKey) }
  }, [])
  useEffect(() => { window.history.replaceState(null, '', `#${pos.i + 1}`) }, [pos.i])

  const slide = SLIDES[pos.i]
  const ink = slide.tone === 'ink'
  const onStage = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('a,button,input,label,[role=button]')) go(1) }
  const ctl = cn('grid size-9 place-items-center rounded-full transition', ink ? 'text-on-ink hover:bg-white/10' : 'text-ink hover:bg-sand')

  return (
    <main aria-label="ReonSight AI pitch" className={cn('fixed inset-0 overflow-hidden transition-colors duration-500', ink ? 'bg-ink' : 'bg-bg')}>
      <div onClick={onStage} className="absolute top-1/2 left-1/2 cursor-default" style={{ width: W, height: H, transform: `translate(-50%, -50%) scale(${scale})` }}>
        <AnimatePresence mode="wait" custom={dir}>
          <motion.section key={slide.id} aria-label={slide.id} custom={dir} className={cn('absolute inset-0 px-[72px] pt-[56px] pb-[64px]', ink ? 'text-on-ink' : 'text-ink')}
            initial={{ opacity: 0, x: dir * 70 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -70 }} transition={{ duration: 0.32, ease: EASE }}>
            {slide.render(pos.step)}
          </motion.section>
        </AnimatePresence>
        <nav aria-label="Slides" className="absolute inset-x-[72px] bottom-4 flex items-center gap-2">
          <button type="button" aria-label="Previous" onClick={() => go(-1)} className={ctl}><ChevronLeft aria-hidden className="size-5" /></button>
          <ol className="flex flex-1 items-center justify-center gap-1.5">
            {SLIDES.map((s, i) => (
              <li key={s.id}>
                <button type="button" aria-label={`${i + 1}. ${s.id}`} aria-current={i === pos.i || undefined} onClick={() => jump(i)}
                  className={cn('block h-2 rounded-full transition-all duration-300', i === pos.i ? 'w-8 bg-sun' : cn('w-2', ink ? 'bg-ink-line hover:bg-sage' : 'bg-line hover:bg-stone'))} />
              </li>
            ))}
          </ol>
          <span className={cn('tabular text-[12px] font-semibold', ink ? 'text-sage' : 'text-muted')}>{pos.i + 1} / {SLIDES.length}</span>
          <button type="button" aria-label="Next" onClick={() => go(1)} className={ctl}><ChevronRight aria-hidden className="size-5" /></button>
          {!STATIC && <Link to="/" aria-label="Close the pitch and open the app" className={ctl}><X aria-hidden className="size-5" /></Link>}
        </nav>
      </div>
    </main>
  )
}
