import { cn } from '@/lib/utils'

/**
 * Prompt chips above the composer (D46), one row that scrolls sideways so they never eat the thread's height.
 * `light` is the phone thread, which sits on the page background.
 */
export function Suggestions({ items, onPick, light = false }: { items: string[]; onPick: (text: string) => void; light?: boolean }) {
  if (!items.length) return null
  return (
    <ul aria-label="Suggested questions" className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
      {items.map((text) => (
        <li key={text} className="shrink-0">
          <button
            type="button"
            onClick={() => onPick(text)}
            className={cn(
              'rounded-full border px-3 text-xs font-semibold whitespace-nowrap transition',
              light ? 'min-h-11 border-line bg-surface text-ink hover:border-stone' : 'min-h-9 border-ink-line text-on-ink hover:border-sage',
            )}
          >
            {text}
          </button>
        </li>
      ))}
    </ul>
  )
}
