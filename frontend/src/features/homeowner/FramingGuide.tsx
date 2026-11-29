import { motion, useReducedMotion } from 'motion/react'
import { ScanLine } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * The example as a framing guide: a drawn scene inside a dashed viewfinder, so the homeowner sees how much
 * to fit in one photo. Drawn, not a photo, so it can never be mistaken for a picture of their home.
 */
export function FramingGuide({ outside, className }: { outside: boolean; className?: string }) {
  return (
    <figure
      className={cn('relative aspect-[4/3] w-full overflow-hidden rounded-tile border border-line bg-sand', className)}
      aria-label={outside ? 'Example framing: the house wall, the ground and the fence in one photo' : 'Example framing'}
    >
      {outside ? <OutdoorScene /> : <PlainScene />}
      <Viewfinder />
      <span className="absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-ink/85 px-3 py-0.5 text-[11.5px] font-semibold text-white">
        Example
      </span>
    </figure>
  )
}

function Viewfinder() {
  const reduce = useReducedMotion()
  return (
    <>
      <motion.span
        aria-hidden
        className="absolute inset-[7%] rounded-[16px] border-[2.5px] border-dashed border-white"
        initial={reduce ? false : { opacity: 0, scale: 1.06 }}
        animate={{ opacity: 0.95, scale: 1 }}
        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      />
      {/* Corner brackets read as "camera" without a single word. */}
      {(['left-[5%] top-[5%] border-l-[3px] border-t-[3px] rounded-tl-[14px]', 'right-[5%] top-[5%] border-r-[3px] border-t-[3px] rounded-tr-[14px]', 'left-[5%] bottom-[5%] border-l-[3px] border-b-[3px] rounded-bl-[14px]', 'right-[5%] bottom-[5%] border-r-[3px] border-b-[3px] rounded-br-[14px]'] as const).map((pos) => (
        <span key={pos} aria-hidden className={cn('absolute size-6 border-ink', pos)} />
      ))}
    </>
  )
}

function Label({ x, y, children }: { x: string; y: string; children: string }) {
  return (
    <span
      className="absolute rounded-[9px] bg-sun px-2 py-[3px] text-[12px] font-bold text-ink shadow-[0_2px_0_0_var(--color-ink)]"
      style={{ left: x, top: y }}
    >
      {children}
    </span>
  )
}

function OutdoorScene() {
  return (
    <>
      <svg viewBox="0 0 400 300" className="absolute inset-0 size-full" aria-hidden preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="hg-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-sky-soft)" />
            <stop offset="1" stopColor="var(--color-sun-soft)" />
          </linearGradient>
        </defs>
        <rect width="400" height="300" fill="url(#hg-sky)" />
        <circle cx="336" cy="58" r="30" fill="var(--color-sun)" opacity="0.18" />
        <circle cx="336" cy="58" r="19" fill="var(--color-sun)" />
        {/* Fence or hedge at the boundary */}
        <g fill="var(--color-surface)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round">
          {[228, 252, 276, 300, 324, 348, 372, 396].map((x) => (
            <path key={x} d={`M${x} 214 V156 l9 -9 l9 9 V214 Z`} />
          ))}
          <line x1="222" y1="174" x2="410" y2="174" />
          <line x1="222" y1="198" x2="410" y2="198" />
        </g>
        {/* House wall, side-on, with a window and a downpipe */}
        <path d="M-4 40 L150 70 L150 236 L-4 262 Z" fill="var(--color-surface)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M-4 40 L150 70 L166 62 L4 26 Z" fill="var(--color-coral-soft)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M44 104 L102 114 L102 160 L44 154 Z" fill="var(--color-sky-soft)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        <line x1="138" y1="74" x2="138" y2="238" stroke="var(--color-ink)" strokeWidth="4" strokeLinecap="round" />
        {/* Ground: where the unit would stand */}
        <path d="M-4 262 L150 236 L410 214 L410 304 L-4 304 Z" fill="var(--color-line)" stroke="var(--color-ink)" strokeWidth="2" strokeLinejoin="round" />
        <path d="M160 250 L222 245 L232 266 L166 272 Z" fill="var(--color-mint)" stroke="var(--color-leaf)" strokeWidth="2" strokeDasharray="6 4" strokeLinejoin="round" />
      </svg>
      <Label x="11%" y="40%">The wall</Label>
      <Label x="58%" y="80%">The ground</Label>
      <Label x="64%" y="34%">The fence</Label>
    </>
  )
}

function PlainScene() {
  return (
    <div className="absolute inset-0 grid place-items-center bg-[linear-gradient(180deg,var(--color-sky-soft),var(--color-sun-soft))]">
      <span className="grid size-14 place-items-center rounded-[16px] bg-surface/80 text-ink">
        <ScanLine aria-hidden className="size-7" strokeWidth={2} />
      </span>
    </div>
  )
}
