import { Agenda } from '../../app/agenda.js'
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

export function AgendaWidget({
  widget,
}: {
  widget: Widget<{ show: 'all' | 'today' | 'later'; events: AgendaEvent[] }>
}) {
  const { today } = useDeck()
  const { show, events } = widget.settings
  const shown = events
    .toSorted(inOrder)
    .filter(
      ({ date }) => (date === today && show !== 'later') || (date > today && show !== 'today'),
    )
  if (shown.length === 0) {
    return <p className="pds-hint">{show === 'today' ? 'Nothing today.' : 'Nothing coming up.'}</p>
  }
  return <Agenda items={shown.map((event, index) => ({ key: String(index), ...event }))} />
}
