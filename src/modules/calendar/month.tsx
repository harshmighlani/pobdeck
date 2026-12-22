import { useDeck } from '../../app/deck.js'
import { datePart, describeTime } from '../../app/times.js'
import { addDays, startOfWeek } from '../../shared/dates.js'
import { daysFrom, keyOf, onDay, type Shown } from './events.js'

const SHOWN = 3

/** The six weeks that a month is drawn in. */
export function monthRange(day: string) {
  const from = startOfWeek(`${day.slice(0, 7)}-01`)
  return { from, to: addDays(from, 41) }
}

/** A month as a grid. Small, it has a dot for each event instead of its name. */
export function Month({
  day,
  events,
  small = false,
  onOpen,
}: {
  /** Any day in the month. */
  day: string
  events: Shown[]
  small?: boolean
  onOpen?: (event: Shown) => void
}) {
  const { today } = useDeck()
  const { from } = monthRange(day)
  const month = day.slice(0, 7)
  // The last week is often all in the next month.
  const days = daysFrom(from, addDays(from, 35).slice(0, 7) > month ? 35 : 42)
  return (
    <div className="deck-month" data-small={small || undefined}>
      <ol className="deck-month-names" aria-hidden="true">
        {days.slice(0, 7).map((date) => (
          <li key={date}>{datePart(date, { weekday: small ? 'narrow' : 'short' })}</li>
        ))}
      </ol>
      <ol className="deck-month-days">
        {days.map((date) => {
          const found = onDay(events, date)
          const label = datePart(date, { weekday: 'long', day: 'numeric', month: 'long' })
          const count = found.length === 1 ? '1 event' : `${found.length} events`
          return (
            <li
              key={date}
              data-other={!date.startsWith(month) || undefined}
              data-today={date === today || undefined}
            >
              <a
                href={`#/calendar/agenda-${date}`}
                aria-label={found.length > 0 ? `${label}, ${count}` : label}
                aria-current={date === today ? 'date' : undefined}
              >
                {Number(date.slice(8))}
                <span className="deck-month-dots" aria-hidden="true">
                  {found.slice(0, SHOWN).map((event) => (
                    <span key={keyOf(event)} data-colour={event.colour} />
                  ))}
                </span>
              </a>
              {!small && found.length > 0 && (
                <ul className="deck-month-events">
                  {found.slice(0, found.length > SHOWN + 1 ? SHOWN : SHOWN + 1).map((event) => (
                    <li key={keyOf(event)} data-colour={event.colour}>
                      <button type="button" onClick={() => onOpen?.(event)}>
                        {event.time && event.date === date && (
                          <span>{describeTime(event.time)} </span>
                        )}
                        {event.title}
                      </button>
                    </li>
                  ))}
                  {found.length > SHOWN + 1 && (
                    <li>
                      <a href={`#/calendar/agenda-${date}`}>{found.length - SHOWN} more</a>
                    </li>
                  )}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
