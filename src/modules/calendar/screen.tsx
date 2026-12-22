import { useState } from 'react'
import { ErrorMessage } from '../../app/action.js'
import { Agenda } from '../../app/agenda.js'
import { useDeck } from '../../app/deck.js'
import { dayPages } from '../../app/modules.js'
import { LoadRecord } from '../../app/record.js'
import { datePart, describeTimes } from '../../app/times.js'
import { addDays, startOfWeek } from '../../shared/dates.js'
import { EventDialog, FeedEventDialog, newEvent, type EventFields } from './event-dialog.js'
import { daysFrom, onDay, toItem, useCalendar, type Feed, type Shown } from './events.js'
import { FeedsDialog } from './feeds-dialog.js'
import { Month, monthRange } from './month.js'

const VIEWS = { month: 'Month', week: 'Week', agenda: 'Agenda' }
type View = keyof typeof VIEWS
const AGENDA_DAYS = 30

/** The address holds the view and a day in it, as in `week-2026-12-22`. */
function readPath(path: string, today: string): { view: View; day: string } {
  const [, view = 'month', day = today] =
    /^(month|week|agenda)(?:-(\d{4}-\d\d-\d\d))?$/.exec(path) ?? []
  return { view: view as View, day: Number.isNaN(Date.parse(day)) ? today : day }
}

const addressOf = (view: View, day: string) => `#/calendar/${view}-${day}`

function rangeOf(view: View, day: string) {
  if (view === 'month') return monthRange(day)
  if (view === 'week') return { from: startOfWeek(day), to: addDays(startOfWeek(day), 6) }
  return { from: day, to: addDays(day, AGENDA_DAYS - 1) }
}

/** A day in the period before or after. */
function move(view: View, day: string, by: 1 | -1) {
  if (view === 'week') return addDays(day, 7 * by)
  if (view === 'agenda') return addDays(day, AGENDA_DAYS * by)
  const first = `${day.slice(0, 7)}-01`
  return by === 1 ? `${addDays(first, 31).slice(0, 7)}-01` : `${addDays(first, -1).slice(0, 7)}-01`
}

function nameOf(view: View, day: string) {
  if (view === 'month') return datePart(day, { month: 'long', year: 'numeric' })
  const { from, to } = rangeOf(view, day)
  const short = { day: 'numeric', month: 'short' } as const
  return `${datePart(from, short)} to ${datePart(to, { ...short, year: 'numeric' })}`
}

/** Opens an event from any list of them. */
export function useEventDialog(feeds: Feed[]) {
  const [opened, setOpened] = useState<Shown | null>(null)
  const close = () => setOpened(null)
  const dialog =
    opened &&
    (opened.id === null ? (
      <FeedEventDialog
        event={opened}
        feed={feeds.find(({ id }) => id === opened.calendar)}
        onClose={close}
      />
    ) : (
      <OwnEvent id={opened.id} occurrence={opened.date} onClose={close} />
    ))
  return { open: setOpened, dialog }
}

export function OwnEvent({
  id,
  occurrence,
  onClose,
}: {
  id: string
  occurrence?: string
  onClose: () => void
}) {
  return (
    <LoadRecord<EventFields> type="event" id={id} onClose={onClose}>
      {({ id, version, updatedAt: _at, updatedBy: _by, ...event }) => (
        <EventDialog
          start={fieldsOf(event)}
          event={{ id, version }}
          {...(occurrence && { occurrence })}
          onClose={onClose}
        />
      )}
    </LoadRecord>
  )
}

/** Only the event's own fields, because a record has others that the command refuses. */
const fieldsOf = (event: EventFields): EventFields =>
  Object.fromEntries(
    Object.keys(newEvent('')).map((name) => [name, event[name as keyof EventFields]]),
  ) as unknown as EventFields

export function CalendarScreen({ path }: { path: string }) {
  const { today } = useDeck()
  const { view, day } = readPath(path, today)
  const { from, to } = rangeOf(view, day)
  const { data, error } = useCalendar(from, to)
  const [adding, setAdding] = useState<string | null>(null)
  const [following, setFollowing] = useState(false)
  const feeds = data?.calendars ?? []
  const { open, dialog } = useEventDialog(feeds)
  const events = data?.events ?? []
  const failed = feeds.filter((feed) => feed.error !== null)

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Calendar views">
          <ul className="flex gap-1">
            {Object.entries(VIEWS).map(([name, label]) => (
              <li key={name}>
                <a
                  href={addressOf(name as View, day)}
                  className="pds-button pds-button-sm deck-toggle"
                  aria-current={view === name ? 'page' : undefined}
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          onClick={() => setFollowing(true)}
        >
          Other calendars
        </button>
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-primary"
          onClick={() => setAdding(day >= from && view !== 'month' ? day : inMonth(day, today))}
        >
          Add event
        </button>
      </div>
      <ErrorMessage error={error} />
      {failed.length > 0 && (
        <p className="pds-alert" role="alert">
          {failed.map(({ name }) => name).join(' and ')} could not be checked, so what is shown may
          be out of date. See Other calendars.
        </p>
      )}
      <section className="pds-card pds-card-lg grid gap-4">
        <header className="flex flex-wrap items-center gap-2">
          <h2 className="pds-card-title grow" aria-live="polite">
            {nameOf(view, day)}
          </h2>
          <a className="pds-button pds-button-sm" href={addressOf(view, move(view, day, -1))}>
            Earlier
          </a>
          <a className="pds-button pds-button-sm" href={addressOf(view, today)}>
            Today
          </a>
          <a className="pds-button pds-button-sm" href={addressOf(view, move(view, day, 1))}>
            Later
          </a>
          {view === 'agenda' &&
            dayPages.map(({ label, address }) => (
              <a
                key={label}
                className="pds-button pds-button-sm pds-button-outline"
                href={address(day)}
              >
                {label}
              </a>
            ))}
        </header>
        {view === 'month' && <Month day={day} events={events} onOpen={open} />}
        {view === 'week' && <Week from={from} events={events} onOpen={open} />}
        {view === 'agenda' &&
          (events.length > 0 ? (
            <Agenda items={events.map((event) => toItem(event, from, feeds, open)).sort(byDay)} />
          ) : (
            data && <p className="pds-hint">Nothing in these {AGENDA_DAYS} days.</p>
          ))}
        {data?.more && <p className="pds-hint">There are more events than fit here.</p>}
      </section>
      {adding && <EventDialog start={newEvent(adding)} onClose={() => setAdding(null)} />}
      {following && <FeedsDialog feeds={feeds} onClose={() => setFollowing(false)} />}
      {dialog}
    </>
  )
}

const byDay = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date)
const inMonth = (day: string, today: string) =>
  today.startsWith(day.slice(0, 7)) ? today : `${day.slice(0, 7)}-01`

function Week({
  from,
  events,
  onOpen,
}: {
  from: string
  events: Shown[]
  onOpen: (event: Shown) => void
}) {
  const { today } = useDeck()
  return (
    <ol className="deck-week">
      {daysFrom(from, 7).map((date) => {
        const items = onDay(events, date)
        return (
          <li key={date} data-today={date === today || undefined}>
            <h3 className="pds-label">
              {datePart(date, { weekday: 'short', day: 'numeric' })}
              {date === today && <span className="sr-only"> (today)</span>}
            </h3>
            {dayPages.map(({ label, address }) => (
              <a
                key={label}
                className="deck-link deck-day-page"
                href={address(date)}
                aria-label={`${label}, ${datePart(date, { weekday: 'long', day: 'numeric', month: 'long' })}`}
              >
                {label}
              </a>
            ))}
            <ul className="deck-week-events">
              {items.map((event) => {
                const { key, title, time, endTime, note, colour } = toItem(event, date, [])
                return (
                  <li key={key} className="pds-agenda-event" data-colour={colour}>
                    <p className="pds-agenda-title">
                      <button
                        type="button"
                        className="deck-text-button"
                        onClick={() => onOpen(event)}
                      >
                        {title}
                      </button>
                    </p>
                    <p className="pds-agenda-note">
                      {[describeTimes(time, endTime), note].filter(Boolean).join(' · ')}
                    </p>
                  </li>
                )
              })}
            </ul>
          </li>
        )
      })}
    </ol>
  )
}
