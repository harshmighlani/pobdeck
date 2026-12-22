import type { ReactNode } from 'react'

/** A figure with its name above it, and a link to where it comes from. */
export function Stat({
  label,
  href,
  children,
}: {
  label?: string | undefined
  href?: string
  children: ReactNode
}) {
  const figure = (
    <dl className="deck-stat">
      <dt className={label ? undefined : 'sr-only'}>{label || 'Value'}</dt>
      <dd className="deck-metric">{children}</dd>
    </dl>
  )
  return href ? (
    <a href={href} className="deck-stat-link block">
      {figure}
    </a>
  ) : (
    figure
  )
}
