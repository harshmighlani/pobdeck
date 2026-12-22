import type { ReactNode } from 'react'

export interface FilterOption<Value extends string> {
  value: Value
  label: ReactNode
  count?: number
}

/** The design system's FilterGroup. It narrows content that stays on the page. */
export function FilterGroup<Value extends string>({
  label,
  options,
  value,
  onValueChange,
}: {
  label: string
  options: readonly FilterOption<Value>[]
  value: Value
  onValueChange: (value: Value) => void
}) {
  return (
    <div role="group" aria-label={label} className="pds-filter-group">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="pds-button pds-button-sm pds-filter"
          aria-pressed={option.value === value}
          onClick={() => onValueChange(option.value)}
        >
          {option.label}
          {option.count !== undefined && <span className="pds-filter-count">{option.count}</span>}
        </button>
      ))}
    </div>
  )
}

/** The same look for links between views of one screen, each with its own address. */
export function ViewLinks({
  label,
  views,
  current,
}: {
  label: string
  views: { id: string; label: string; href: string; count?: number }[]
  current: string
}) {
  return (
    <nav aria-label={label}>
      <ul className="pds-filter-group">
        {views.map(({ id, label, href, count }) => (
          <li key={id}>
            <a
              href={href}
              className="pds-button pds-button-sm pds-filter"
              aria-current={id === current ? 'page' : undefined}
            >
              {label}
              {count !== undefined && <span className="pds-filter-count">{count}</span>}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
