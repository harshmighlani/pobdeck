import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { COLOUR_NAMES, Field } from '../../app/fields.js'
import type { Tag } from './notes.js'

/** Renames, moves, recolours or deletes a tag, on every note that has it. */
export function TagDialog({ tag, onClose }: { tag: Tag; onClose: () => void }) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const [path, setPath] = useState(tag.path)
  const [colour, setColour] = useState(tag.colour)
  return (
    <Dialog title={`Tag: ${tag.path}`} onClose={onClose}>
      {(close) => {
        const send = (input: object) =>
          run(async () => {
            await runCommand('notes_organise', { tag: tag.path, ...input })
            await refresh()
            close()
          })
        const submit = (event: FormEvent) => {
          event.preventDefault()
          void send({ action: 'edit_tag', newPath: path, colour })
        }
        return (
          <form onSubmit={submit} className="grid gap-4">
            <Field label="Name">
              {(id) => (
                <>
                  <input
                    id={id}
                    className="pds-input"
                    required
                    maxLength={200}
                    aria-describedby={`${id}-hint`}
                    value={path}
                    onChange={(event) => setPath(event.target.value)}
                  />
                  <p id={`${id}-hint`} className="pds-hint">
                    Put it inside another with a slash, such as work/clients.
                  </p>
                </>
              )}
            </Field>
            <Field label="Colour">
              {(id) => (
                <select
                  id={id}
                  className="pds-input"
                  value={colour}
                  onChange={(event) => setColour(event.target.value as Tag['colour'])}
                >
                  {Object.entries(COLOUR_NAMES).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <ErrorMessage error={error} />
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="pds-button pds-button-primary" disabled={busy}>
                Save
              </button>
              <button
                type="button"
                className="pds-button"
                disabled={busy}
                onClick={() => {
                  window.location.hash = '#/notes'
                  void send({ action: 'delete_tag' })
                }}
              >
                Delete tag
              </button>
            </div>
            <p className="pds-hint">Deleting a tag keeps its notes. It can be undone in History.</p>
          </form>
        )
      }}
    </Dialog>
  )
}
