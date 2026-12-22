import { useDeck } from './deck.js'
import type { LabelColour } from '../shared/colours.js'
import { datePart, describeTimes } from './times.js'

export interface AgendaItem {
  key: string
  title: string
  /** The day it is listed under. */
  date: string
  time: string
  endTime?: string
  note: string
  colour: LabelColour
  onOpen?: () => void
}

/** Things by day, each day with a date tile. They must already be in order. */
export function Agenda({ items }: { items: AgendaItem[] }) {
  const { today } = useDeck()
  return (
    <ol className="pds-agenda">
      {[...Map.groupBy(items, ({ date }) => date)].map(([date, members]) => (
        <li key={date} className="pds-agenda-day">
          <time
            dateTime={date}
            className="pds-date-tile"
            data-today={date === today ? true : undefined}
          >
            <span>{date === today ? 'Today' : datePart(date, { weekday: 'short' })}</span>
            <strong>{datePart(date, { day: 'numeric' })}</strong>
            <span>{datePart(date, { month: 'short' })}</span>
          </time>
          <ul className="pds-agenda-events">
            {members.map(({ key, date: _, ...item }) => (
              <AgendaEvent key={key} {...item} />
            ))}
          </ul>
        </li>
      ))}
    </ol>
  )
}

export function AgendaEvent({
  title,
  time,
  endTime = '',
  note,
  colour,
  onOpen,
}: Omit<AgendaItem, 'key' | 'date'>) {
  return (
    <li className="pds-agenda-event" data-colour={colour}>
      <p className="pds-agenda-title">
        {onOpen ? (
          <button type="button" className="deck-text-button" onClick={onOpen}>
            {title}
          </button>
        ) : (
          title
        )}
      </p>
      <p className="pds-agenda-note">
        {[describeTimes(time, endTime), note].filter(Boolean).join(' · ')}
      </p>
    </li>
  )
}
