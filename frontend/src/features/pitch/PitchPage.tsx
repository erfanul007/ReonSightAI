// The pitch as slides inside the app, so it uses the real tokens, fonts, bots and status chips (UI_UX §2).
// Keys: → / Space next, ← back, Home / End, F fullscreen. A click on the stage also goes forward.
// Screenshots in public/deck are real runs on the challenge dataset (Birkenallee 3, Ahornweg 2), not mock data. Logos in public/deck/logos:
// Simple Icons (CC0) and the partners' own marks.
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { AnimatePresence, MotionGlobalConfig, motion } from 'motion/react'
import { ArrowRight, Ban, Camera, ChevronLeft, ChevronRight, ClipboardCheck, Download, Ear, FileCheck, Hand, MessageSquareText, Quote, Ruler, ShieldQuestion, Sparkles, TriangleAlert, X, Zap } from 'lucide-react'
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
// ?print lays every slide out as one page, fully revealed and still: `make pitch` prints it to the PDF behind the download button.
const PRINT = new URLSearchParams(window.location.search).has('print')
if (PRINT) MotionGlobalConfig.skipAnimations = true
const PDF = 'deck/ReonSight-pitch.pdf'
// Challenge dataset photos, as used in the test visits (evaluation/scripts/build_visits.py).
const PHOTO = { cabinet: '1l7ird1l7ird1l7i', asbestos: 'j2dsl7j2dsl7j2ds' }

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

/** A partner or technology logo on a white tile, so one file works on light and ink slides. Files: public/deck/logos. */
const Brand = ({ name, className }: { name: string; className?: string }) => (
  <span className={cn('grid size-11 shrink-0 place-items-center rounded-[12px] border border-line bg-white p-2', className)}>
    <img src={asset(`deck/logos/${name.includes('.') ? name : `${name}.svg`}`)} alt="" draggable={false} className="size-full object-contain" />
  </span>
)

// ---------- 1 · title

function TitleSlide() {
  return (
    <div className="grid h-full grid-cols-[1fr_1fr] items-center gap-10">
      <div>
        <R><Logo className="mb-10 origin-left scale-125" /></R>
        <R delay={0.12}><Title className="text-[76px] whitespace-nowrap">No surprises on<br /><span className="text-leaf">installation day.</span></Title></R>
        <R delay={0.28}><p className="mt-7 max-w-[450px] text-[22px] leading-snug text-muted">ReonSight turns one site visit into a planning checklist your planner can trust.</p></R>
        <R delay={0.42}>
          <p className="mt-9 inline-flex items-center gap-3 rounded-full border border-line bg-surface py-1.5 pr-5 pl-1.5 text-[13px] font-semibold">
            <Brand name="reonic" className="size-8 rounded-full border-0 p-0" />Reonic track · Big Berlin Hack 2026
          </p>
        </R>
      </div>
      <R delay={0.3} x={40} y={0} className="relative pt-[70px]">
        <Crew name="Link" say="259 facts found" delay={1.1} className="absolute top-0 left-8" />
        <Crew name="Doubt" say="16 points still open" working delay={1.5} className="absolute top-0 right-24" />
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
        <span>checklist fields, typed by hand after every visit. <span className="text-sage">The expensive ones are the easy ones to miss.</span></span>
      </R>
    </div>
  )
}

// ---------- 3 · how it works, in the installer's day (PRD §2 journey)

const JOURNEY = [
  { icon: Camera, when: 'On site', who: 'Consultant', title: 'Shoot, film, talk.', body: 'Photos, a walkthrough clip, the conversation or a voice note. No new habits.' },
  { icon: Sparkles, when: 'Minutes later', who: 'ReonSight', title: 'The checklist is drafted.', body: 'Every field comes with its proof, or is marked open.' },
  { icon: ClipboardCheck, when: 'Review', who: 'Consultant', title: 'Check, not type.', body: 'Accept, correct or reject each answer. Risks come first.' },
  { icon: MessageSquareText, when: 'Gaps', who: 'Homeowner', title: 'A missing photo by SMS.', body: 'The homeowner gets a message and sends it. No second visit.' },
  { icon: FileCheck, when: 'Handover', who: 'Planner', title: 'Ready to plan, or not yet.', body: 'The planner gets the checklist and a report, with every risk settled.' },
]

function JourneySlide() {
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>How it works</Kicker></R>
      <R delay={0.1}><Title className="text-[54px]">From the doorstep to the <span className="text-leaf">planner's desk.</span></Title></R>
      <div className="mt-10 grid flex-1 grid-cols-5 gap-4">
        {JOURNEY.map(({ icon: Icon, when, who, title, body }, i) => (
          <R key={when} delay={0.25 + i * 0.14}>
            <Sticker className={cn('relative flex h-full flex-col px-5 py-5', who === 'ReonSight' && 'bg-ink text-on-ink')}>
              <div className="flex items-center justify-between">
                <span className="grid size-[50px] place-items-center rounded-[15px] border-2 border-ink bg-sun text-ink"><Icon aria-hidden className="size-6" strokeWidth={2.25} /></span>
                <span className={cn('font-display text-[40px] leading-none tracking-[-0.03em]', who === 'ReonSight' ? 'text-ink-line' : 'text-line')}>{i + 1}</span>
              </div>
              <p className={cn('mt-5 text-[12.5px] font-bold tracking-[.1em] uppercase', who === 'ReonSight' ? 'text-sun' : 'text-sun-text')}>{when} · {who}</p>
              <p className="mt-1.5 font-display text-[23px] leading-tight tracking-[-0.02em]">{title}</p>
              <p className={cn('mt-2.5 text-[15.5px] leading-snug', who === 'ReonSight' ? 'text-sage' : 'text-muted')}>{body}</p>
            </Sticker>
          </R>
        ))}
      </div>
      <R delay={1.1} className="pt-5 text-[19px] font-semibold">The consultant stops typing and starts reviewing. <span className="text-muted">The planner gets a visit they can build on.</span></R>
    </div>
  )
}

// ---------- 3 · the product

const STATUSES: ChipStatus[] = ['filled', 'missing', 'conflict', 'needs_human']

function ProductSlide() {
  const rows = [
    { icon: Quote, title: 'Every answer shows its source', body: <>The photo, the second of video or the exact sentence. One click.</> },
    { icon: ShieldQuestion, title: "It says when it isn't sure", body: <><span className="mb-1.5 flex flex-wrap gap-1.5">{STATUSES.map((s) => <StatusChip key={s} status={s} />)}</span>Gaps and contradictions get flagged. Nothing is guessed.</> },
    { icon: Hand, title: 'The consultant decides', body: <>Accept, correct or reject. An open asbestos or meter cabinet risk stops the handover to planning.</> },
  ]
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>Why installers can trust it</Kicker></R>
      <R delay={0.1}><Title className="text-[50px]">Photos and the conversation go in.<br />A checklist <span className="text-leaf">with proof</span> comes out.</Title></R>
      <div className="mt-8 grid min-h-0 flex-1 grid-cols-[0.78fr_1.22fr] gap-10">
        <ul className="space-y-5">
          {rows.map(({ icon: Icon, title, body }, i) => (
            <motion.li key={title} initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, ease: EASE, delay: 0.35 + i * 0.3 }} className="flex gap-4">
              <span className="grid size-[54px] shrink-0 place-items-center rounded-[16px] border-2 border-ink bg-sun shadow-[0_4px_0_0_#10241c]"><Icon aria-hidden className="size-7" strokeWidth={2.25} /></span>
              <div>
                <p className="font-display text-[24px] leading-tight tracking-[-0.02em]">{title}</p>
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

// ---------- 5 · the hard cases. Every line in quotes is a flag from the Birkenallee 3 run of 29 Nov
// (evaluation/reports/V2-C-20261129T105700.json), as the pipeline wrote it.

const CASES = [
  { icon: TriangleAlert, title: 'It knows what 1970s roof sheets mean', flag: 'Suspected asbestos in 1970s corrugated fibre-cement roof sheets', stop: true },
  { icon: Ear, title: 'It hears one thing and sees another', flag: 'Conflicting roof covering and roof-face evidence between transcript and photos' },
  { icon: Zap, title: 'It reads the fuse box', flag: 'Meter cabinet assessment needed due to screw-in fuses', stop: true },
  { icon: Ruler, title: 'It thinks like an installer', flag: 'Narrow 60 cm side passage with gate and cables restricts outdoor unit access' },
  { icon: Hand, title: 'It remembers the promised photo', flag: 'Promised on site, not in the visit: core hole, inside' },
  { icon: Ban, title: 'It knows what is not your job', flag: 'Requested top-floor air conditioning outside company scope' },
]

function CasesSlide() {
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>One real run · Birkenallee 3 · 5 photos, 1 clip, 1 conversation</Kicker></R>
      <R delay={0.1}><Title className="text-[54px]">Six things a busy consultant <span className="text-leaf">can miss.</span></Title></R>
      <div className="mt-8 grid flex-1 grid-cols-3 grid-rows-2 gap-5">
        {CASES.map(({ icon: Icon, title, flag, stop }, i) => (
          <R key={title} delay={0.25 + i * 0.1}>
            <Sticker className="flex h-full flex-col px-6 py-5">
              <div className="flex items-center gap-3">
                <span className="grid size-[42px] shrink-0 place-items-center rounded-[13px] border-2 border-ink bg-sun"><Icon aria-hidden className="size-5" strokeWidth={2.25} /></span>
                <p className="font-display text-[21px] leading-tight tracking-[-0.02em]">{title}</p>
              </div>
              <p className="mt-3.5 font-mono text-[13.5px] leading-snug text-ink-2">"{flag}"</p>
              {stop && <p className="mt-auto pt-2 text-[12.5px] font-bold tracking-[.08em] text-coral-text uppercase">Blocks planning until checked</p>}
            </Sticker>
          </R>
        ))}
      </div>
      <p className="pt-3 text-[12px] text-muted">Quoted as the pipeline wrote them, 29 Nov 2026.</p>
    </div>
  )
}

// ---------- 4 · closing the gap

function GapSlide({ step }: { step: number }) {
  return (
    <div className="grid h-full grid-cols-[1fr_410px] gap-14">
      <div className="flex flex-col">
        <R><Kicker ink>Instead of a second visit</Kicker></R>
        <R delay={0.1}><Title className="text-[50px] text-bg">Missing a photo? <span className="text-sun">Ask the homeowner by SMS.</span></Title></R>
        <R delay={0.25} className="mt-9">
          <div className="flex items-center gap-5 rounded-tile bg-surface px-6 py-5 text-ink">
            <div className="grid size-[92px] shrink-0 place-items-center overflow-hidden rounded-card border-2 border-dashed border-stone bg-sand">
              {step >= 1
                ? <motion.div initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', duration: 0.6, bounce: 0.4, delay: 0.2 }} className="size-full"><Shot id={PHOTO.asbestos} alt="The grey corrugated roof sheets" /></motion.div>
                : <Camera aria-hidden className="size-8 text-stone" />}
            </div>
            <div className="flex-1">
              <p className="text-[13px] font-semibold text-muted">Required photo</p>
              <p className="text-[21px] font-semibold">Close-up of the roof sheets</p>
            </div>
            <StatusChip key={step >= 1 ? 'f' : 'm'} status={step >= 1 ? 'filled' : 'missing'} className="px-3.5 py-1.5 text-[14px]" />
          </div>
        </R>
        <R on={step >= 1} className="mt-5 text-[18px] text-sage">ReonSight writes the message. The consultant approves it. The homeowner replies with the photo, and the checklist fills in.</R>
        <R delay={0.4} className="mt-auto flex items-center gap-3 text-[14px] font-semibold text-on-ink">
          <Brand name="vonage" className="size-9" />
          <span>Sent through Vonage, only after the consultant approves.</span>
        </R>
      </div>
      <R delay={0.3} x={40} y={0} className="relative self-center pt-[62px]">
        <Crew name="Echo" say="I wrote this from what is missing" delay={1.1} className="absolute top-0 left-[38%]" />
        <Frame src="sms.jpg" alt="The copilot's SMS draft to the homeowner, asking for a photo of the roof sheets, with an Approve and send button" label="Birkenallee 3 · SMS draft" />
      </R>
    </div>
  )
}

// ---------- 5 · the engine (AGENT_WORKFLOWS §2, §3)

const STATIONS: { bots: string[]; role: string; note: string }[] = [
  { bots: ['Sort'], role: 'Intake', note: 'Takes in photos, clips, voice' },
  { bots: ['Scout'], role: 'Planner', note: 'Decides what this visit must prove' },
  { bots: ['Lens', 'Echo'], role: 'Investigators', note: 'Look and listen, one source at a time' },
  { bots: ['Link'], role: 'Knowledge graph', note: 'Joins all facts into one picture of the house' },
  { bots: ['Tick'], role: 'Analyst', note: 'Answers the checklist, with sources' },
  { bots: ['Doubt'], role: 'Sceptic', note: 'Re-reads the evidence, rejects weak claims' },
  { bots: ['Rig'], role: 'Publisher', note: 'Code checks every answer before it lands' },
]
const RULES = [
  ['The AI proposes.', 'Fixed rules decide.'],
  ['Two sources disagree?', 'Both are kept and shown.'],
  ['Fix one answer.', 'Only that part runs again.'],
]

function EngineSlide({ step }: { step: number }) {
  return (
    <div className="flex h-full flex-col text-on-ink">
      <R><Kicker ink>The engine</Kicker></R>
      <R delay={0.1}><Title className="text-[52px] text-bg">A crew of AI agents. <span className="text-sun">One job each.</span></Title></R>
      <div className="relative mt-12 grid grid-cols-7 gap-2">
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
              <p className="mt-0.5 text-[16px] font-semibold">{role}</p>
              <p className="mx-auto mt-1 max-w-[150px] text-[13px] leading-snug text-sage">{note}</p>
            </motion.div>
          </div>
        ))}
      </div>
      <R on={step >= 1} className="mt-16 grid grid-cols-3 gap-5">
        {RULES.map(([a, b]) => (
          <div key={a} className="rounded-tile border border-ink-line bg-white/5 px-6 py-5">
            <p className="font-display text-[25px] leading-tight tracking-[-0.02em]">{a}<br /><span className="text-sun">{b}</span></p>
          </div>
        ))}
      </R>
    </div>
  )
}

// ---------- numbers. Risks and source links are exact counts over eight full runs (docs/evaluation.md).
// Time and cost are rounded from the three runs of 29 Nov 2026 at thinking level low (D58): 3.6 to 4.1 minutes and
// $2.47 to $2.71 a visit at the Gemini list price. Both move from run to run, so the slide shows estimates.

const VISITS = [
  { name: 'A clear house', caught: 'Old meter cabinet', risks: '1 of 1' },
  { name: 'A high-risk house', caught: 'Asbestos roof, old meter cabinet', risks: '2 of 2' },
  { name: 'A house full of contradictions', caught: 'Hot-water contradiction', risks: '1 of 1' },
]

const Fig = ({ n, unit, ink, big }: { n: string; unit: string; ink?: boolean; big?: boolean }) => (
  <p className={cn('tabular font-display leading-none tracking-[-0.03em]', big ? 'text-[60px]' : 'text-[34px]')}>
    <span className={ink ? 'text-sun' : 'text-leaf'}>{n}</span><span className={cn('ml-1.5 font-sans font-semibold tracking-normal', big ? 'text-[15px]' : 'text-[13px]', ink ? 'text-sage' : 'text-muted')}>{unit}</span>
  </p>
)

const Label = ({ ink, children }: { ink?: boolean; children: ReactNode }) => (
  <p className={cn('text-[12.5px] font-bold tracking-[.1em] uppercase', ink ? 'text-sun' : 'text-sun-text')}>{children}</p>
)

function NumbersSlide() {
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>Measured on Reonic's photos, transcripts and checklist</Kicker></R>
      <R delay={0.1}><Title className="text-[54px]">It caught every risk that <span className="text-leaf">costs money.</span></Title></R>
      <div className="mt-7 grid grid-cols-3 gap-4">
        {VISITS.map(({ name, caught, risks }, i) => (
          <R key={name} delay={0.25 + i * 0.12}>
            <Sticker className="flex h-full flex-col px-5 py-4">
              <Label>Visit {i + 1}</Label>
              <p className="mt-1 font-display text-[22px] leading-tight tracking-[-0.02em]">{name}</p>
              <p className="mt-1.5 mb-3 text-[14.5px] leading-snug text-muted">Caught: <span className="font-semibold text-ink">{caught}</span></p>
              <div className="mt-auto"><Fig n={risks} unit="critical risks" /></div>
            </Sticker>
          </R>
        ))}
      </div>
      <div className="mt-4 grid flex-1 grid-cols-3 gap-4">
        <R delay={0.6}>
          <Sticker className="flex h-full flex-col px-5 py-4">
            <Label>A full visit</Label>
            <div className="my-auto"><Fig big n="~4" unit="minutes, hands off" /></div>
            <p className="text-[13px] font-semibold text-muted">Photos and transcript in, cited report out.</p>
          </Sticker>
        </R>
        <R delay={0.7}>
          <Sticker className="flex h-full flex-col px-5 py-4">
            <Label>AI cost</Label>
            <div className="my-auto"><Fig big n="~$3" unit="a visit" /></div>
            <p className="text-[13px] font-semibold text-muted">An estimate. It moves with every run.</p>
          </Sticker>
        </R>
        <R delay={0.8}>
          <div className="flex h-full flex-col rounded-tile bg-ink px-5 py-4 text-on-ink">
            <Label ink>Then a human steps in</Label>
            <p className="mt-1 font-display text-[22px] leading-tight tracking-[-0.02em]">Only what changed runs again.</p>
            <div className="mt-auto space-y-2.5 pt-3">
              <Fig ink n="~1 min" unit="to correct an answer, for cents" />
              <Fig ink n="~3 min" unit="for a new photo, under $1" />
            </div>
          </div>
        </R>
      </div>
      <R delay={0.95} className="mt-4 grid grid-cols-3 gap-4 rounded-tile border-2 border-ink bg-surface px-6 py-3.5">
        <Fig n="4 of 4" unit="critical risks caught, in every run" />
        <Fig n="2,600+" unit="source links checked, all valid" />
        <Fig n="0" unit="risky claims published without evidence" />
      </R>
      <p className="pt-2.5 text-[12px] text-muted">Three test visits built from the challenge dataset, expected answers written first; eight full runs. Time and cost are estimates from the latest runs at the Gemini list price and vary from run to run.</p>
    </div>
  )
}

const Sticker = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn('rounded-tile border-2 border-ink bg-surface shadow-sticker', className)}>{children}</div>
)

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
            <p className="text-[13px] font-bold tracking-[.1em] text-sun-text uppercase">{PRINT ? "An example installer" : "Drag to your own numbers"}</p>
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
            <p className="mt-auto pt-4 text-[13px] leading-snug text-sage">Your numbers, simple math: a {REVIEW_MIN} minute review instead of typing, and half of the second trips avoided. Surprises on installation day come on top.</p>
          </div>
        </R>
      </div>
    </div>
  )
}

// ---------- 8 · partners (README "Partner technologies"; each one is a thin adapter in backend/src/reonsight/integrations)

const PARTNERS = [
  { logo: 'googlegemini', name: 'Google Gemini', job: 'The eyes and the brain', how: 'Reads every photo, clip and sentence, fills the checklist, then double-checks its own work.', where: 'Every stage · the copilot' },
  { logo: 'gradium', name: 'Gradium', job: 'The ears', how: 'A voice note spoken on site becomes a transcript. You can also just ask the copilot out loud.', where: 'Voice notes · voice ask' },
  { logo: 'vonage', name: 'Vonage', job: 'The line to the homeowner', how: 'Texts the homeowner for the one photo that is missing, after the consultant approves.', where: 'Follow-up SMS' },
  { logo: 'tavily', name: 'Tavily', job: 'The lookup', how: 'Finds the data sheet for the inverter or boiler from the model number on its label.', where: 'Equipment references' },
  { logo: 'aikido.png', name: 'Aikido', job: 'The guard', how: 'Reviewed the whole repository. 46 findings, one of them high, ranked into our hardening list.', where: 'Code security review' },
]

function PartnersSlide() {
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>Partner tracks</Kicker></R>
      <R delay={0.1}><Title className="text-[54px]">Five partners. <span className="text-leaf">Five real jobs.</span></Title></R>
      <div className="mt-9 grid flex-1 grid-cols-5 gap-4">
        {PARTNERS.map(({ logo, name, job, how, where }, i) => (
          <R key={name} delay={0.25 + i * 0.12}>
            <Sticker className="flex h-full flex-col px-5 py-6">
              <Brand name={logo} className="size-16 rounded-[16px] p-3" />
              <p className="mt-5 font-display text-[24px] leading-tight tracking-[-0.02em]">{name}</p>
              <p className="mt-1 text-[14px] font-bold tracking-[.06em] text-sun-text uppercase">{job}</p>
              <p className="mt-4 text-[15.5px] leading-snug text-muted">{how}</p>
              <p className="mt-auto pt-4 font-mono text-[12px] font-semibold text-ink-2">{where}</p>
            </Sticker>
          </R>
        ))}
      </div>
    </div>
  )
}

// ---------- 9 · under the hood: a glance, not a tour

const STACK = [
  ['langgraph', 'LangGraph', 'the pipeline'],
  ['pydantic', 'Pydantic', 'typed contracts'],
  ['postgresql', 'PostgreSQL', 'one source of truth'],
  ['fastapi', 'FastAPI', 'API and live events'],
  ['python', 'Python', 'backend'],
  ['react', 'React', 'the app'],
  ['typescript', 'TypeScript', 'end to end types'],
  ['ffmpeg', 'ffmpeg', 'video keyframes'],
]
const EXTRAS = [
  'A knowledge graph of every house',
  'Questions rendered as A2UI v0.9 controls',
  '"I\'ll send a photo of that": spoken promises are checked',
  'Live progress, streamed while the crew works',
  'A recorded run replays with no network',
  '540+ tests, none calls a paid API',
]

function HoodSlide() {
  return (
    <div className="flex h-full flex-col text-on-ink">
      <R><Kicker ink>For the curious</Kicker></R>
      <R delay={0.1}><Title className="text-[54px] text-bg">There is a lot <span className="text-sun">under the hood.</span></Title></R>
      <div className="mt-9 grid grid-cols-4 gap-3.5">
        {STACK.map(([logo, name, job], i) => (
          <R key={name} delay={0.25 + i * 0.06}>
            <div className="flex items-center gap-3.5 rounded-tile border border-ink-line bg-white/5 px-4 py-3.5">
              <Brand name={logo} />
              <div>
                <p className="text-[17px] leading-tight font-semibold">{name}</p>
                <p className="text-[13px] text-sage">{job}</p>
              </div>
            </div>
          </R>
        ))}
      </div>
      <div className="mt-11 grid grid-cols-3 gap-x-8 gap-y-6">
        {EXTRAS.map((t, i) => (
          <R key={t} delay={0.8 + i * 0.08} className="flex items-baseline gap-3 text-[19px] font-semibold">
            <i aria-hidden className="size-2 shrink-0 -translate-y-0.5 rounded-full bg-sun" />{t}
          </R>
        ))}
      </div>
      <R delay={1.4} className="mt-auto pb-3 text-[15px] text-sage">Built on Reonic's own checklist blocks and option IDs, so it reads any checklist made from them.</R>
    </div>
  )
}

// ---------- 10 · close

function CloseSlide() {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <motion.div initial={{ scale: 0.3, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', duration: 0.9, bounce: 0.5 }} className="mb-7 w-fit rounded-[30px] shadow-[0_8px_0_0_var(--color-sun)]">
        <LogoMark className="size-[104px]" />
      </motion.div>
      <R delay={0.2}><Title className="text-[96px]">Visit once. <span className="text-leaf">Plan right.</span></Title></R>
      <R delay={0.4}><p className="mt-5 text-[23px] text-muted">Fewer second trips. Fewer surprises on installation day. Less paperwork.</p></R>
      <div className="mt-9 flex items-end gap-3">
        {['Sort', 'Scout', 'Lens', 'Echo', 'Link', 'Tick', 'Doubt', 'Rig'].map((b, i) => <Crew key={b} name={b} size={1.25} delay={0.8 + i * 0.09} />)}
      </div>
      <p className="mt-1.5 font-mono text-[11.5px] font-semibold tracking-[.14em] text-muted uppercase">The crew, reporting for duty</p>
      {!STATIC && !PRINT && (
        <R delay={1.5}>
          <Link to="/" className="mt-6 inline-flex items-center gap-3 rounded-full border-2 border-ink bg-sun px-7 py-3 font-display text-[21px] tracking-[-0.02em] shadow-sticker transition hover:-translate-y-0.5 motion-reduce:hover:translate-y-0">
            Open a visit<ArrowRight aria-hidden className="size-6" strokeWidth={2.5} />
          </Link>
        </R>
      )}
    </div>
  )
}

// ---------- 12 · team

const TEAM = [{ name: 'Denis Geist' }, { name: 'Tehran Hamidzada' }, { name: 'Md Erfanul Islam Bhuiyan', role: 'Captain' }]

function TeamSlide() {
  return (
    <div className="flex h-full flex-col">
      <R><Kicker>The team</Kicker></R>
      <R delay={0.1}><Title>Built by team <span className="text-leaf">ReonSight.</span></Title></R>
      <div className="my-auto grid grid-cols-3 gap-5">
        {TEAM.map(({ name, role }, i) => (
          <R key={name} delay={0.3 + i * 0.12}>
            <Sticker className="flex h-full flex-col items-center px-6 py-9 text-center">
              <span aria-hidden className="grid size-[88px] place-items-center rounded-full bg-ink font-display text-[40px] text-sun">{name[0]}</span>
              <p className="mt-5 font-display text-[26px] leading-tight tracking-[-0.02em]">{name}</p>
              {role && <p className="mt-3 rounded-full bg-sand px-3 py-1 text-[12px] font-bold tracking-[.1em] uppercase">{role}</p>}
            </Sticker>
          </R>
        ))}
      </div>
    </div>
  )
}

// ---------- the deck

type SlideDef = { id: string; tone: 'light' | 'ink'; steps: number; render: (step: number) => ReactNode }
const SLIDES: SlideDef[] = [
  { id: 'Title', tone: 'light', steps: 0, render: () => <TitleSlide /> },
  { id: 'The problem', tone: 'ink', steps: 2, render: (s) => <PainSlide step={s} /> },
  { id: 'How it works', tone: 'light', steps: 0, render: () => <JourneySlide /> },
  { id: 'The product', tone: 'light', steps: 0, render: () => <ProductSlide /> },
  { id: 'Hard cases', tone: 'light', steps: 0, render: () => <CasesSlide /> },
  { id: 'Ask the homeowner', tone: 'ink', steps: 1, render: (s) => <GapSlide step={s} /> },
  { id: 'The engine', tone: 'ink', steps: 1, render: (s) => <EngineSlide step={s} /> },
  { id: 'Numbers', tone: 'light', steps: 0, render: () => <NumbersSlide /> },
  { id: 'Value', tone: 'light', steps: 0, render: () => <ImpactSlide /> },
  { id: 'Partners', tone: 'light', steps: 0, render: () => <PartnersSlide /> },
  { id: 'Under the hood', tone: 'ink', steps: 0, render: () => <HoodSlide /> },
  { id: 'Team', tone: 'light', steps: 0, render: () => <TeamSlide /> },
  { id: 'Close', tone: 'light', steps: 0, render: () => <CloseSlide /> },
]
const STEPS = SLIDES.map((s) => s.steps)
const fit = () => Math.min(window.innerWidth / W, window.innerHeight / H)
const fromHash = (): Pos => ({ i: Math.min(SLIDES.length - 1, Math.max(0, (Number(window.location.hash.slice(1)) || 1) - 1)), step: 0 })

const PAD = 'px-[72px] pt-[56px] pb-[64px]'

export const PitchPage = () => (PRINT ? <PrintDeck /> : <Deck />)

function PrintDeck() {
  return (
    <main aria-label="ReonSight AI pitch">
      <style>{`@page { size: ${W}px ${H}px; margin: 0 } html { print-color-adjust: exact; -webkit-print-color-adjust: exact }`}</style>
      {SLIDES.map((s) => (
        <section key={s.id} aria-label={s.id} style={{ width: W, height: H }} className={cn('relative break-after-page overflow-hidden', PAD, s.tone === 'ink' ? 'bg-ink text-on-ink' : 'bg-bg text-ink')}>
          {s.render(s.steps)}
        </section>
      ))}
    </main>
  )
}

function Deck() {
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
          <motion.section key={slide.id} aria-label={slide.id} custom={dir} className={cn('absolute inset-0', PAD, ink ? 'text-on-ink' : 'text-ink')}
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
          <a href={asset(PDF)} download aria-label="Download the pitch as PDF" title="Download as PDF" className={ctl}><Download aria-hidden className="size-5" /></a>
          {!STATIC && <Link to="/" aria-label="Close the pitch and open the app" className={ctl}><X aria-hidden className="size-5" /></Link>}
        </nav>
      </div>
    </main>
  )
}
