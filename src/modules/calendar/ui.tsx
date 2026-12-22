import { ErrorMessage } from '../../app/action.js'
import { Agenda } from '../../app/agenda.js'
import type { Widget } from '../../app/api.js'
import { useDeck, type ModuleUi } from '../../app/deck.js'
import { datePart } from '../../app/times.js'
import { addDays } from '../../shared/dates.js'
import { isOver, toItem, useCalendar, useClock } from './events.js'
import { Month, monthRange } from './month.js'
import { CalendarScreen, OwnEvent, useEventDialog } from './screen.js'

/** What is on from today, for some number of days. */
function Coming({ days, count, empty }: { days: number; count: number; empty: string }) {
  const { today } = useDeck()
  const { data, error } = useCalendar(today, addDays(today, days - 1))
  const clock = useClock(data?.timeZone)
  const { open, dialog } = useEventDialog(data?.calendars ?? [])
  if (!data) return <ErrorMessage error={error} />
  // What is over today stays in Today, so that the day can be looked back on.
  const events = data.events.filter((event) => days === 1 || !isOver(event, today, clock))
  return (
    <>
      <ErrorMessage error={error} />
      {events.length === 0 ? (
        <p className="pds-hint">{empty}</p>
      ) : (
        <Agenda
          items={events.slice(0, count).map((event) => toItem(event, today, data.calendars, open))}
        />
      )}
      {dialog}
    </>
  )
}

const TodayWidget = () => <Coming days={1} count={50} empty="Nothing on today." />

function NextWidget({ widget }: { widget: Widget<{ days: number; count: number }> }) {
  return <Coming {...widget.settings} empty="Nothing coming up." />
}

function MonthWidget({ widget }: { widget: Widget }) {
  const { today } = useDeck()
  const { from, to } = monthRange(today)
  const { data, error } = useCalendar(from, to)
  return (
    <div className="grid gap-3">
      <ErrorMessage error={error} />
      {!widget.title && (
        <h2 className="pds-card-title">{datePart(today, { month: 'long', year: 'numeric' })}</h2>
      )}
      <Month day={today} events={data?.events ?? []} small />
    </div>
  )
}

export default {
  widgets: {
    calendar_today: TodayWidget,
    calendar_next: NextWidget,
    calendar_month: MonthWidget,
  },
  screen: { name: 'calendar', title: 'Calendar', component: CalendarScreen },
  results: { event: { label: 'Event', dialog: OwnEvent } },
} satisfies ModuleUi
