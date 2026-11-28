import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** The quiet "back" link in a step's footer. Plain muted text, never a button. */
export function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="rounded-md text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
      {children}
    </Link>
  )
}
