import type { ReactNode } from 'react'

/** The design system's EmptyState: what is missing from a whole screen, and what to do about it. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="pds-card pds-empty-state">
      <h2 className="pds-card-title">{title}</h2>
      {children && <p className="pds-hint">{children}</p>}
    </div>
  )
}
