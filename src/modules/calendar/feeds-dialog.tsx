import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { COLOUR_NAMES, ColourLabel, Field } from '../../app/fields.js'
import { formatTime } from '../../app/format.js'
import { LABEL_COLOURS, type LabelColour } from '../../shared/colours.js'
import type { Feed } from './events.js'

export function FeedsDialog({ feeds, onClose }: { feeds: Feed[]; onClose: () => void }) {
  return (
    <Dialog title="Other calendars" onClose={onClose}>
      {() => (
        <div className="grid gap-6">
          {feeds.length > 0 && (
            <ul className="grid gap-3">
              {feeds.map((feed) => (
                <FeedItem key={feed.id} feed={feed} />
              ))}
            </ul>
          )}
          <AddFeed />
        </div>
      )}
    </Dialog>
  )
}

function useFeedEdit() {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const edit = (input: object, then?: () => void) =>
    void run(async () => {
      await runCommand('calendar_feed_edit', input)
      await refresh()
      then?.()
    })
  return { busy, error, edit }
}

function ColourSelect({
  value,
  onChange,
  ...rest
}: {
  value: LabelColour
  onChange: (colour: LabelColour) => void
  id?: string
  'aria-label'?: string
}) {
  return (
    <select
      {...rest}
      className="pds-input"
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

function FeedItem({ feed }: { feed: Feed }) {
  const { busy, error, edit } = useFeedEdit()
  const { id, version, name, colour, checkedAt } = feed
  return (
    <li className="deck-panel grid gap-3">
      <ColourLabel colour={colour}>{name}</ColourLabel>
      <p className="pds-hint">Last checked {formatTime(checkedAt)}</p>
      <ErrorMessage error={error ?? feed.error} />
      <div className="flex flex-wrap items-center gap-2">
        <span>
          <ColourSelect
            aria-label={`Colour of ${name}`}
            value={colour}
            onChange={(colour) => edit({ action: 'update', id, version, colour })}
          />
        </span>
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          disabled={busy}
          onClick={() => edit({ action: 'refresh', id })}
        >
          {busy ? 'Checking…' : 'Check now'}
        </button>
        <button
          type="button"
          className="pds-button pds-button-sm"
          aria-label={`Stop following ${name}`}
          disabled={busy}
          onClick={() => edit({ action: 'delete', id, version })}
        >
          Stop following
        </button>
      </div>
    </li>
  )
}

function AddFeed() {
  const { busy, error, edit } = useFeedEdit()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [colour, setColour] = useState<LabelColour>('teal')

  function submit(event: FormEvent) {
    event.preventDefault()
    edit({ action: 'add', name, url, colour }, () => {
      setName('')
      setUrl('')
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <h3 className="pds-card-title">Follow a calendar</h3>
      <Field label="Name">
        {(id) => (
          <input
            id={id}
            className="pds-input"
            required
            maxLength={50}
            placeholder="Such as Work"
            value={name}
            onChange={({ target }) => setName(target.value)}
          />
        )}
      </Field>
      <Field label="Private iCal address">
        {(id) => (
          <input
            id={id}
            className="pds-input"
            required
            maxLength={2000}
            inputMode="url"
            autoComplete="off"
            placeholder="https://"
            value={url}
            onChange={({ target }) => setUrl(target.value)}
          />
        )}
      </Field>
      <Field label="Colour">
        {(id) => <ColourSelect id={id} value={colour} onChange={setColour} />}
      </Field>
      <details>
        <summary className="deck-summary">Where to find the address</summary>
        <ul className="grid gap-2 pt-3">
          <li>
            <strong>Google Calendar:</strong> open the calendar’s settings on a computer, and copy
            “Secret address in iCal format”.
          </li>
          <li>
            <strong>Outlook:</strong> in Settings, open Calendar, then Shared calendars. Publish the
            calendar and copy the ICS link. Your employer may not allow this for a work calendar.
          </li>
        </ul>
      </details>
      <p className="pds-hint">
        Anyone with this address can read the calendar, so the deck never shows it again or gives it
        to agents. Agents can read the events.
      </p>
      <ErrorMessage error={error} />
      <button
        type="submit"
        className="pds-button pds-button-primary justify-self-start"
        disabled={busy}
      >
        {busy ? 'Checking…' : 'Follow'}
      </button>
    </form>
  )
}
