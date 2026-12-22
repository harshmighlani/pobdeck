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
  const now = show === 'later' ? [] : sorted.filter(({ date }) => date === today)
  const later = show === 'today' ? [] : sorted.filter(({ date }) => date > today)
  if (now.length + later.length === 0) {
    return <p className="pds-hint">{show === 'today' ? 'Nothing today.' : 'Nothing coming up.'}</p>
  }
  return (
    <div className="grid gap-4">
      {now.length > 0 && (
        <section className="grid gap-2">
          {show === 'all' && <h3 className="pds-label">Today</h3>}
          <ul>
            {now.map((event, index) => (
              <li key={index} className="deck-timeline-event" data-colour={event.colour}>
                <EventText event={event} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {later.length > 0 && (
        <ul className="deck-agenda-days">
          {[...Map.groupBy(later, ({ date }) => date)].map(([date, members]) => (
            <li key={date} className="deck-agenda-day">
              <time dateTime={date} className="deck-date-tile">
                <span>{part(date, { weekday: 'short' })}</span>
                <strong>{part(date, { day: 'numeric' })}</strong>
                <span>{part(date, { month: 'short' })}</span>
              </time>
              <ul className="grid min-w-0 gap-2">
                {members.map((event, index) => (
                  <li key={index}>
                    <EventText event={event} />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function EventText({ event: { title, time, note, colour } }: { event: AgendaEvent }) {
  return (
    <>
      <p className="deck-link-title break-words">{title}</p>
      <p className="pds-hint flex flex-wrap gap-x-2 break-words">
        <span>{describeTime(time)}</span>
        {note && (
          <span className="deck-label" data-colour={colour}>
            {note}
          </span>
        )}
      </p>
    </>
  )
}
