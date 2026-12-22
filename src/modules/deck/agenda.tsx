import type { Widget } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import type { LabelColour } from '../../shared/colours.js'

interface AgendaEvent {
  title: string
  date: string
  time: string
  note: string
  colour: LabelColour
}

// All-day events have an empty time, so they come first.
const inOrder = (a: AgendaEvent, b: AgendaEvent) =>
  a.date.localeCompare(b.date) || a.time.localeCompare(b.time)

const describeTime = (time: string) =>
  time === ''
    ? 'All day'
    : new Date(`1970-01-01T${time}`).toLocaleTimeString(undefined, { timeStyle: 'short' })

const part = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' })

export function AgendaWidget({
  widget,
}: {
  widget: Widget<{ show: 'all' | 'today' | 'later'; events: AgendaEvent[] }>
}) {
  const { today } = useDeck()
  const { show, events } = widget.settings
  const sorted = events.toSorted(inOrder)
  const shown = sorted.filter(
    ({ date }) => (date === today && show !== 'later') || (date > today && show !== 'today'),
  )
  if (shown.length === 0) {
    return <p className="pds-hint">{show === 'today' ? 'Nothing today.' : 'Nothing coming up.'}</p>
  }
  return (
    <ul className="deck-agenda-days">
      {[...Map.groupBy(shown, ({ date }) => date)].map(([date, members]) => (
        <li key={date} className="deck-agenda-day">
          <time
            dateTime={date}
            className="deck-date-tile"
            data-today={date === today ? true : undefined}
          >
            <span>{date === today ? 'Today' : part(date, { weekday: 'short' })}</span>
            <strong>{part(date, { day: 'numeric' })}</strong>
            <span>{part(date, { month: 'short' })}</span>
          </time>
          <ul className="grid min-w-0 gap-3">
            {members.map(({ title, time, note, colour }, index) => (
              <li key={index} className="deck-agenda-event" data-colour={colour}>
                <p className="deck-link-title break-words">{title}</p>
                <p className="pds-hint break-words">
                  {[describeTime(time), note].filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  )
}
