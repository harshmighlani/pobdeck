import { useId, type ReactNode } from 'react'
import { LABEL_COLOURS, type LabelColour } from '../shared/colours.js'
import { WEEKDAYS, type Weekday } from '../shared/dates.js'

/** A label above a form control, which takes the id it is given. */
export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className="pds-label">
        {label}
      </label>
      {children(id)}
    </div>
  )
}

/** A name with a coloured dot. */
export function ColourLabel({ colour, children }: { colour: LabelColour; children: ReactNode }) {
  return (
    <span className="deck-label" data-colour={colour}>
      {children}
    </span>
  )
}

const COLOUR_NAMES: Record<LabelColour, string> = {
  grey: 'Grey',
  blue: 'Blue',
  green: 'Green',
  amber: 'Amber',
  red: 'Red',
  teal: 'Teal',
  violet: 'Violet',
  pink: 'Pink',
}

export function ColourSelect({
  value,
  onChange,
  className = '',
  ...rest
}: {
  value: LabelColour
  onChange: (colour: LabelColour) => void
  id?: string
  'aria-label'?: string
  disabled?: boolean
  className?: string
}) {
  return (
    <select
      {...rest}
      className={`pds-input ${className}`}
      value={value}
      onChange={({ target }) => onChange(target.value as LabelColour)}
    >
      {LABEL_COLOURS.map((colour) => (
        <option key={colour} value={colour}>
          {COLOUR_NAMES[colour]}
        </option>
      ))}
    </select>
  )
}

export const DAY_NAMES: Record<Weekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
}

export function WeekdayPicker({
  chosen,
  onChange,
}: {
  chosen: Weekday[]
  onChange: (chosen: Weekday[]) => void
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {WEEKDAYS.map((day) => (
        <button
          key={day}
          type="button"
          className="pds-button pds-button-sm deck-toggle"
          aria-pressed={chosen.includes(day)}
          onClick={() =>
            onChange(
              WEEKDAYS.filter((other) =>
                other === day ? !chosen.includes(day) : chosen.includes(other),
              ),
            )
          }
        >
          {DAY_NAMES[day]}
        </button>
      ))}
    </div>
  )
}
