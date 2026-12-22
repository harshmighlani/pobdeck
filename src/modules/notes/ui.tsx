import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand, type Actor, type Widget } from '../../app/api.js'
import { useCommand, useDeck, type ModuleUi } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { describe, formatTime } from '../../app/format.js'
import { MarkdownInput } from '../../app/markdown-input.js'
import { Markdown } from '../../app/markdown.js'
import { LoadRecord } from '../../app/record.js'
import { withoutMarks } from '../../shared/markdown.js'

const MAX_LENGTH = 4000

interface Note {
  id: string
  text: string
  version: number
  updatedAt: string
  updatedBy: Actor
}

function NotesWidget({ widget }: { widget: Widget<{ count: number }> }) {
  const { data, error } = useCommand<{ noteCount: number; notes: Note[] }>('notes_list', {
    limit: widget.settings.count,
  })
  return (
    <div className="grid gap-4">
      <AddNote />
      <ErrorMessage error={error} />
      {data?.noteCount === 0 && <p className="pds-hint">No notes yet.</p>}
      <ul className="grid gap-3">
        {data?.notes.map((note) => (
          <NoteCard key={note.id} note={note} />
        ))}
      </ul>
      {data && data.noteCount > data.notes.length && (
        <p className="pds-hint">
          Showing {data.notes.length} of {data.noteCount} notes.
        </p>
      )}
    </div>
  )
}

function AddNote() {
  const id = useId()
  const { refresh } = useDeck()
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
      <label htmlFor={id} className="pds-label">
        New note
      </label>
      <MarkdownInput id={id} rows={3} maxLength={MAX_LENGTH} value={text} onChange={setText} />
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

function NoteCard({ note }: { note: Note }) {
  const { refresh } = useDeck()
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
      <li className="deck-panel">
        <EditNote note={editing} onDone={() => setEditing(null)} />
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
    <li className="deck-panel grid gap-2">
      <Markdown text={note.text} />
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
          aria-label={`Edit note: ${withoutMarks(note.text).slice(0, 40)}`}
          onClick={() => setEditing(note)}
        >
          Edit
        </button>
        <button
          type="button"
          className="pds-button pds-button-sm"
          aria-label={`Delete note: ${withoutMarks(note.text).slice(0, 40)}`}
          disabled={busy}
          onClick={remove}
        >
          Delete
        </button>
      </div>
    </li>
  )
}

function EditNote({
  note,
  rows = 3,
  startWithPreview = false,
  onDone,
}: {
  note: Note
  rows?: number
  startWithPreview?: boolean
  onDone: () => void
}) {
  const { refresh } = useDeck()
  const [text, setText] = useState(note.text)
  const { busy, error, run } = useAction()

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
      <MarkdownInput
        label="Edit note"
        rows={rows}
        maxLength={MAX_LENGTH}
        value={text}
        onChange={setText}
        autoFocus
        startWithPreview={startWithPreview}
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

function NoteDialog({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <LoadRecord<Pick<Note, 'text'>> type="note" id={id} onClose={onClose}>
      {(note) => <OpenNote note={note} onClose={onClose} />}
    </LoadRecord>
  )
}

function OpenNote({ note: opened, onClose }: { note: Note; onClose: () => void }) {
  // The version being edited stays fixed, so a change made meanwhile is noticed when saving.
  const [note] = useState(opened)
  return (
    <Dialog title="Note" onClose={onClose}>
      {(close) => (
        <div className="grid gap-3">
          <EditNote note={note} rows={10} startWithPreview onDone={close} />
          <p className="pds-hint break-words">
            {describe(note.updatedBy)} · {formatTime(note.updatedAt)}
          </p>
        </div>
      )}
    </Dialog>
  )
}

export default {
  widgets: { notes: NotesWidget },
  results: { note: { label: 'Note', dialog: NoteDialog } },
  quickAdd: [
    {
      label: 'Add note',
      order: 2,
      maxLength: MAX_LENGTH,
      add: (text) => runCommand('notes_add', { text }),
    },
  ],
} satisfies ModuleUi
