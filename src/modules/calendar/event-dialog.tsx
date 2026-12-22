import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { COLOUR_NAMES, Field } from '../../app/fields.js'
import { MarkdownInput } from '../../app/markdown-input.js'
import { RepeatFields, type RepeatChoice } from '../../app/repeat-fields.js'
import { datePart, describeTimes } from '../../app/times.js'
import { LABEL_COLOURS, type LabelColour } from '../../shared/colours.js'
import { addDays, daysBetween } from '../../shared/dates.js'
import type { Feed, Shown } from './events.js'

export interface EventFields {
  title: string
  date: string
  endDate: string
  time: string
  endTime: string
  place: string
  note: string
  colour: LabelColour
  repeat: (RepeatChoice & { until: string | null }) | null
  skip: string[]
}

export const newEvent = (date: string): EventFields => ({
  title: '',
  date,
  endDate: date,
  time: '',
  endTime: '',
  place: '',
  note: '',
  colour: 'blue',
  repeat: null,
  skip: [],
})

const fullDate = (date: string) =>
  datePart(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })

/** Adds an event, or changes the one given. */
export function EventDialog({
  start,
  event: opened,
  occurrence,
  onClose,
}: {
  start: EventFields
  event?: { id: string; version: number }
  /** The date it was opened from, if it repeats. */
  occurrence?: string
  onClose: () => void
}) {
  // The version being edited stays fixed, so a change made meanwhile is noticed when saving.
  const [event] = useState(opened)
  const [form, setForm] = useState(start)
  const [timed, setTimed] = useState(start.time !== '')
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const set = (changed: Partial<EventFields>) => setForm((latest) => ({ ...latest, ...changed }))

  const save = (change: object, close: () => void) =>
    run(async () => {
      await runCommand('events_edit', { changes: [{ ...event, ...change }] })
      await refresh()
      close()
    })
  function submit(submitted: FormEvent, close: () => void) {
    submitted.preventDefault()
    const times = timed ? {} : { time: '', endTime: '' }
    void save({ action: event ? 'update' : 'add', ...form, ...times }, close)
  }

  return (
    <Dialog title={event ? 'Edit event' : 'New event'} onClose={onClose}>
      {(close) => (
        <form onSubmit={(submitted) => submit(submitted, close)} className="grid gap-4">
          <Field label="Title">
            {(id) => (
              <input
                id={id}
                className="pds-input"
                required
                maxLength={200}
                value={form.title}
                onChange={({ target }) => set({ title: target.value })}
              />
            )}
          </Field>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="deck-checkbox"
              checked={!timed}
              onChange={({ target }) => setTimed(!target.checked)}
            />
            All day
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={form.repeat ? 'First date' : 'Date'}>
              {(id) => (
                <input
                  id={id}
                  type="date"
                  className="pds-input"
                  required
                  value={form.date}
                  onChange={({ target }) => {
                    if (!target.value) return
                    // It stays as long as it was.
                    const days = Math.max(0, daysBetween(form.date, form.endDate))
                    set({ date: target.value, endDate: addDays(target.value, days) })
                  }}
                />
              )}
            </Field>
            {timed && (
              <Field label="Starts">
                {(id) => (
                  <input
                    id={id}
                    type="time"
                    className="pds-input"
                    required
                    value={form.time}
                    onChange={({ target }) => set({ time: target.value })}
                  />
                )}
              </Field>
            )}
            <Field label="Last date">
              {(id) => (
                <input
                  id={id}
                  type="date"
                  className="pds-input"
                  required
                  min={form.date}
                  value={form.endDate}
                  onChange={({ target }) => target.value && set({ endDate: target.value })}
                />
              )}
            </Field>
            {timed && (
              <Field label="Ends">
                {(id) => (
                  <input
                    id={id}
                    type="time"
                    className="pds-input"
                    value={form.endTime}
                    onChange={({ target }) => set({ endTime: target.value })}
                  />
                )}
              </Field>
            )}
          </div>
          <RepeatFields
            repeat={form.repeat}
            onChange={(repeat) =>
              set({ repeat: repeat && { ...repeat, until: form.repeat?.until ?? null } })
            }
          />
          {form.repeat && (
            <Field label="Stop repeating after">
              {(id) => (
                <input
                  id={id}
                  type="date"
                  className="pds-input"
                  min={form.date}
                  value={form.repeat!.until ?? ''}
                  onChange={({ target }) =>
                    set({ repeat: { ...form.repeat!, until: target.value || null } })
                  }
                />
              )}
            </Field>
          )}
          <Field label="Place">
            {(id) => (
              <input
                id={id}
                className="pds-input"
                maxLength={200}
                value={form.place}
                onChange={({ target }) => set({ place: target.value })}
              />
            )}
          </Field>
          <Field label="Colour">
            {(id) => (
              <select
                id={id}
                className="pds-input"
                value={form.colour}
                onChange={({ target }) => set({ colour: target.value as LabelColour })}
              >
                {LABEL_COLOURS.map((colour) => (
                  <option key={colour} value={colour}>
                    {COLOUR_NAMES[colour]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Note">
            {(id) => (
              <MarkdownInput
                id={id}
                rows={3}
                maxLength={4000}
                value={form.note}
                onChange={(note) => set({ note })}
                startWithPreview
              />
            )}
          </Field>
          <ErrorMessage error={error} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="pds-button pds-button-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            {event && occurrence && start.repeat && (
              <button
                type="button"
                className="pds-button"
                disabled={busy}
                onClick={() =>
                  void save({ action: 'update', skip: [...start.skip, occurrence] }, close)
                }
              >
                Skip {datePart(occurrence, { day: 'numeric', month: 'short' })} only
              </button>
            )}
            {event && (
              <button
                type="button"
                className="pds-button"
                disabled={busy}
                onClick={() => void save({ action: 'delete' }, close)}
              >
                {start.repeat ? 'Delete every one' : 'Delete'}
              </button>
            )}
          </div>
        </form>
      )}
    </Dialog>
  )
}

/** An event from a feed, which can only be changed where it came from. */
export function FeedEventDialog({
  event,
  feed,
  onClose,
}: {
  event: Shown
  feed: Feed | undefined
  onClose: () => void
}) {
  const { date, endDate, time, endTime, place, note, title } = event
  return (
    <Dialog title={title} onClose={onClose}>
      {() => (
        <div className="grid gap-4">
          <p>
            {fullDate(date)}
            {endDate > date && ` to ${fullDate(endDate)}`}
            <br />
            {describeTimes(time, endTime)}
          </p>
          {place && <p className="whitespace-pre-line break-words">{place}</p>}
          {/* Plain text, because other people write it. */}
          {note && <p className="whitespace-pre-line break-words">{note}</p>}
          <p className="pds-hint">
            From {feed?.name ?? 'another calendar'}. To change it, use that calendar.
          </p>
        </div>
      )}
    </Dialog>
  )
}
