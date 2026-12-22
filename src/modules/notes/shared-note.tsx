import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { useDeck } from '../../app/deck.js'
import { Field } from '../../app/fields.js'
import { readShared } from '../../shared/share.js'
import { addOnce } from './add.js'
import { MAX_TITLE } from './limits.js'
import { addressOf } from './notes.js'

/** What another app shared, to look at before it is saved. */
export function SharedNote({ path }: { path: string }) {
  const [shared, setShared] = useState(() => readShared(path))
  // Chosen once, so that trying again cannot add it twice.
  const [id] = useState(() => crypto.randomUUID())
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      await addOnce({ id, ...shared })
      await refresh()
      // In place of this page, so that going back does not offer it again.
      window.location.replace(addressOf(id))
    })
  }
  return (
    <form onSubmit={submit} className="deck-note">
      <h2 className="pds-dialog-title">Save to your notes?</h2>
      <Field label="Title">
        {(field) => (
          <input
            id={field}
            className="pds-input"
            maxLength={MAX_TITLE}
            value={shared.title}
            onChange={(event) => setShared({ ...shared, title: event.target.value })}
          />
        )}
      </Field>
      <Field label="Text">
        {(field) => (
          <textarea
            id={field}
            className="pds-input pds-textarea"
            rows={10}
            value={shared.text}
            onChange={(event) => setShared({ ...shared, text: event.target.value })}
          />
        )}
      </Field>
      <ErrorMessage error={error} />
      <div className="flex gap-2">
        <button
          type="submit"
          className="pds-button pds-button-primary"
          disabled={busy || !(shared.title.trim() || shared.text.trim())}
        >
          {busy ? 'Saving…' : 'Save note'}
        </button>
        <button
          type="button"
          className="pds-button"
          onClick={() => window.location.replace('#/notes')}
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
