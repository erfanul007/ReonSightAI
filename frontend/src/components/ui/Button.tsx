import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export type ButtonVariant = 'sun' | 'ink' | 'ghost' | 'quiet' | 'link' | 'locked' | 'onInk'
type Size = 'sm' | 'md' | 'lg'

const VARIANTS: Record<ButtonVariant, string> = {
  // The one primary per view (UI_UX §1.3): sun fill, ink text.
  sun: 'bg-sun text-ink border-sun hover:-translate-y-px hover:shadow-[0_6px_18px_-6px_rgb(255_176_32/70%)] active:translate-y-0',
  ink: 'bg-ink text-white border-ink hover:bg-deep hover:-translate-y-px active:translate-y-0',
  ghost: 'bg-surface text-ink border-ink hover:bg-sand hover:-translate-y-px active:translate-y-0',
  quiet: 'bg-transparent text-ink border-line hover:bg-sand hover:border-stone',
  link: 'border-transparent bg-transparent px-1 text-muted underline underline-offset-4 decoration-stone hover:text-ink hover:decoration-ink',
  // A blocked action stays visible with its reason next to it; never a silent grey button.
  locked: 'border-dashed border-stone bg-transparent text-muted cursor-not-allowed',
  onInk: 'bg-transparent text-white border-sage/60 hover:bg-ink-2 hover:border-sage',
}

const SIZES: Record<Size, string> = {
  sm: 'min-h-9 px-3 text-[13px] rounded-[11px]',
  md: 'min-h-11 px-4 text-sm rounded-btn',
  lg: 'min-h-13 px-5 text-[15px] rounded-btn',
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: Size }

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'ghost', size = 'md', className, type = 'button', disabled, ...props },
  ref,
) {
  const v = disabled && variant !== 'link' ? 'locked' : variant
  return (
    <button
      ref={ref}
      type={type}
      data-variant={variant}
      disabled={disabled}
      className={cn(
        'inline-flex select-none items-center justify-center gap-2 border-2 font-bold tracking-[-0.005em]',
        'transition-[transform,box-shadow,background-color,border-color,color] duration-150 ease-out',
        'disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none',
        SIZES[size],
        VARIANTS[v],
        className,
      )}
      {...props}
    />
  )
})
