import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

type Variant = 'primary' | 'secondary' | 'ghost' | 'link'
type Size = 'md' | 'lg'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-primary text-white hover:bg-primary/90 disabled:bg-primary/40',
  secondary: 'border border-border bg-surface text-foreground hover:bg-background disabled:text-muted-foreground',
  ghost: 'text-foreground hover:bg-background disabled:text-muted-foreground',
  link: 'px-0 text-primary underline-offset-4 hover:underline disabled:text-muted-foreground',
}

const SIZES: Record<Size, string> = {
  md: 'h-9 px-3.5 text-sm',
  lg: 'h-11 px-5 text-[15px]',
}

/** The one button. Use a single `primary` per screen. */
export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      type={type}
      data-variant={variant}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed',
        SIZES[size],
        VARIANTS[variant],
        variant === 'link' && 'h-auto',
        className,
      )}
      {...props}
    />
  )
}
