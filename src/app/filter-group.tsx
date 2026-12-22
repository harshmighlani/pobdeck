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
