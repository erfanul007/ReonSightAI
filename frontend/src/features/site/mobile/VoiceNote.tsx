import type { ReactNode } from 'react'
import { Mic, Square } from 'lucide-react'
import { MAX_VOICE_SECONDS, useVoiceRecorder, X1_COPY } from '@/features/assistant'
import { cn } from '@/lib/utils'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const PROBLEM: Record<string, string> = {
  denied: X1_COPY.voiceDenied,
  unsupported: X1_COPY.voiceUnsupported,
  failed: X1_COPY.voiceFailed,
}

/**
 * P2 composer row: the typing composer (`children`) next to a big mic. Tap to record, tap to stop and send; the note
 * goes up as audio and the transcript comes back from the backend, never from here.
 */
export function VoiceNote({
  onRecorded,
  disabled = false,
  children,
}: {
  onRecorded: (file: File) => void
  disabled?: boolean
  children: (recording: boolean) => ReactNode // the composer; it holds off while a note records
}) {
  const { state, elapsed, start, stop } = useVoiceRecorder(onRecorded)
  const recording = state === 'recording'
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      {recording && (
        <p role="status" className="tabular text-xs font-semibold text-coral-text">
          Recording · {clock(elapsed)} of {clock(MAX_VOICE_SECONDS)}
        </p>
      )}
      {PROBLEM[state] && <p role="alert" className="text-xs font-semibold text-coral-text">{PROBLEM[state]}</p>}
      {/* Board P2 `.comp`: one ink bar, 22 px radius, the composer then the mic as a 44 px square in a 56 px target. */}
      <div className="flex items-center gap-1 rounded-[22px] bg-ink py-1 pr-1 pl-2 text-on-ink">
        <div className="min-w-0 flex-1">{children(recording)}</div>
        <button
          type="button"
          aria-label={recording ? 'Stop and send the voice note' : 'Record a voice note'}
          aria-pressed={recording}
          disabled={state === 'unsupported' || (disabled && !recording)}
          onClick={() => (recording ? stop() : void start())}
          className={cn(
            'group grid size-14 shrink-0 place-items-center rounded-control disabled:cursor-not-allowed',
          )}
        >
          <span
            className={cn(
              'grid size-11 place-items-center rounded-control group-disabled:opacity-45',
              recording ? 'bg-coral text-white' : 'bg-ink-2 text-white',
            )}
          >
            {recording ? <Square aria-hidden className="size-4" /> : <Mic aria-hidden className="size-5" />}
          </span>
        </button>
      </div>
    </div>
  )
}
