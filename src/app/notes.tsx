import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type Note } from './api.js'
import { describe, formatTime } from './format.js'

const MAX_LENGTH = 4000

interface Refreshes {
  refresh: () => Promise<void>
}

export function AddNote({ refresh }: Refreshes) {
  const [text, setText] = useState('')
  const { busy, error, run } = useAction()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      await runCommand('notes_add', { text })
      setText('')
      await refresh()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <label htmlFor="note" className="pds-label">
        New note
      </label>
      <textarea
        id="note"
        className="pds-input pds-textarea"
        rows={3}
        maxLength={MAX_LENGTH}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <ErrorMessage error={error} />
      <button
        className="pds-button pds-button-primary justify-self-start"
        type="submit"
        disabled={busy || !text.trim()}
      >
        {busy ? 'Adding…' : 'Add note'}
      </button>
    </form>
  )
}

export function NoteCard({ note, refresh }: { note: Note } & Refreshes) {
  // The version being edited stays fixed, so a change made meanwhile is noticed when saving.
  const [editing, setEditing] = useState<Note | null>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const { busy, error, run } = useAction()

  // Return keyboard focus to the Edit button once it is back on the page.
  const wasEditing = useRef(false)
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus()
    wasEditing.current = editing !== null
  }, [editing])

  if (editing) {
    return (
      <li className="pds-panel">
        <EditNote note={editing} refresh={refresh} onDone={() => setEditing(null)} />
      </li>
    )
  }

  const remove = () =>
    run(async () => {
      await runCommand('notes_delete', { id: note.id, version: note.version })
      await refresh()
    })
  const edited = note.version > 1

  return (
    <li className="pds-panel grid gap-2">
      <p className="break-words whitespace-pre-wrap">{note.text}</p>
      <p className="pds-hint break-words">
        {edited && 'Changed by '}
        {describe(note.updatedBy)} · {formatTime(note.updatedAt)}
      </p>
      <ErrorMessage error={error} />
      <div className="flex gap-2">
        <button
          ref={editButton}
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          aria-label={`Edit note: ${note.text.slice(0, 40)}`}
          onClick={() => setEditing(note)}
        >
          Edit
        </button>
        <button
          type="button"
          className="pds-button pds-button-sm"
          aria-label={`Delete note: ${note.text.slice(0, 40)}`}
          disabled={busy}
          onClick={remove}
        >
          Delete
        </button>
      </div>
    </li>
  )
}

function EditNote({ note, refresh, onDone }: { note: Note; onDone: () => void } & Refreshes) {
  const [text, setText] = useState(note.text)
  const { busy, error, run } = useAction()
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => input.current?.focus(), [])

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      await runCommand('notes_update', { id: note.id, version: note.version, text })
      await refresh()
      onDone()
    })
  }

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => event.key === 'Escape' && onDone()}
      className="grid gap-3"
    >
      <textarea
        ref={input}
        className="pds-input pds-textarea"
        aria-label="Edit note"
        rows={3}
        maxLength={MAX_LENGTH}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <ErrorMessage error={error} />
      <div className="flex gap-2">
        <button
          type="submit"
          className="pds-button pds-button-sm pds-button-primary"
          disabled={busy || !text.trim() || text.trim() === note.text}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="pds-button pds-button-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  )
}
