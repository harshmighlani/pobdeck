import { useId, useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand, type Widget } from '../../app/api.js'
import { askToRefresh } from '../../app/changes.js'
import { useCommand, useDeck, type ModuleUi } from '../../app/deck.js'
import { describe, formatTime } from '../../app/format.js'
import { withoutMarks } from '../../shared/markdown.js'
import { dailyId } from './daily.js'
import { exportedNotes } from './export.js'
import { MAX_TEXT, MAX_TITLE } from './limits.js'
import { NoteBody } from './note-body.js'
import { NoteEditor, SaveStatus } from './note-editor.js'
import { addressOf, inTree, usePages, type Note } from './notes.js'
import { NotesScreen } from './screen.js'
import { isStarted, startNote, useSession } from './session.js'
import { PageLink } from './sidebar.js'
import { writeVault } from './vault.js'

/** Longer notes are cut short in a list, with a link to the rest. */
const isLong = (text: string) => text.length > 900 || text.split('\n').length > 16

function NotesWidget({ widget }: { widget: Widget<{ count: number }> }) {
  const { data, error } = useCommand<{ noteCount: number; notes: Note[] }>('notes_list', {
    limit: widget.settings.count,
  })
  return (
    <div className="grid gap-4">
      <WriteHere />
      <ErrorMessage error={error} />
      {data?.noteCount === 0 && <p className="pds-hint">No notes yet.</p>}
      <ul className="grid gap-3">
        {data?.notes.map((note) => (
          <WidgetNote key={note.id} note={note} />
        ))}
      </ul>
      {data && data.noteCount > data.notes.length && (
        <a className="deck-link" href="#/notes">
          All {data.noteCount} notes
        </a>
      )}
    </div>
  )
}

function WidgetNote({ note }: { note: Note }) {
  const { refresh } = useDeck()
  const [editing, setEditing] = useState(false)
  const { busy, error, run } = useAction()
  const name = (note.title || withoutMarks(note.text)).slice(0, 40)

  if (editing) {
    return (
      <li className="deck-panel">
        <EditInPlace id={note.id} onDone={() => setEditing(false)} />
      </li>
    )
  }
  const remove = () =>
    run(async () => {
      await runCommand('notes_organise', { action: 'delete', notes: [note.id] })
      await refresh()
    })

  return (
    <li className="deck-panel grid gap-2">
      <div className="grid gap-2" data-clip={isLong(note.text) || undefined}>
        <NoteBody note={{ ...note, cover: null }} />
      </div>
      <p className="pds-hint break-words">
        {note.version > 1 && 'Changed by '}
        {describe(note.updatedBy)} · {formatTime(note.updatedAt)}
      </p>
      <ErrorMessage error={error} />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          aria-label={`Edit note: ${name}`}
          onClick={() => setEditing(true)}
        >
          Edit
        </button>
        <a
          className="pds-button pds-button-sm"
          href={addressOf(note.id)}
          aria-label={`Open note: ${name}`}
        >
          Open
        </a>
        <button
          type="button"
          className="pds-button pds-button-sm"
          aria-label={`Delete note: ${name}`}
          disabled={busy}
          onClick={() => void remove()}
        >
          Delete
        </button>
      </div>
    </li>
  )
}

/** Writes in a note without leaving the dashboard. It saves by itself, as on the note's own page. */
function EditInPlace({ id, onDone }: { id: string; onDone: () => void }) {
  const { data, error } = useCommand<{ notes: Note[] }>('notes_list', { id })
  const session = useSession(id, data?.notes[0])
  if (!session) return isStarted(id) ? null : <ErrorMessage error={error} />
  return (
    <div className="grid gap-3">
      <NoteEditor session={session} by={data?.notes[0]?.updatedBy} autoFocus compact />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          onClick={() => {
            // Read what was typed a moment ago before the editor goes.
            onDone()
            setTimeout(askToRefresh, 500)
          }}
        >
          Done
        </button>
        <SaveStatus session={session} />
      </div>
    </div>
  )
}

function WriteHere() {
  const [id, setId] = useState<string | null>(null)
  if (id) return <EditInPlace id={id} onDone={() => setId(null)} />
  return (
    <button
      type="button"
      className="pds-button pds-button-outline justify-self-start"
      onClick={() => setId(startNote())}
    >
      Write a note
    </button>
  )
}

function PinnedWidget({ widget }: { widget: Widget<{ note: string }> }) {
  const id = widget.settings.note
  const { data, error } = useCommand<{ notes: Note[] }>('notes_list', { id })
  if (error !== null) return <p className="pds-hint">This note is no longer on the deck.</p>
  const note = data?.notes[0]
  if (note?.id !== id) return null
  return (
    <div className="grid gap-3">
      <NoteBody note={note} />
      <a className="deck-link" href={addressOf(id)}>
        Open note
      </a>
    </div>
  )
}

function RecentWidget({ widget }: { widget: Widget<{ count: number; tag: string }> }) {
  const { data, error } = usePages()
  if (!data) return <ErrorMessage error={error} />
  const tag = data.tags.find(({ id }) => id === widget.settings.tag)
  if (widget.settings.tag && !tag) {
    return <p className="pds-hint">This tag is no longer on the deck.</p>
  }
  const recent = data.pages
    .filter(
      ({ archived, template, tags }) =>
        !archived &&
        template === 'none' &&
        (!tag || tags.some((path) => path === tag.path || path.startsWith(`${tag.path}/`))),
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, widget.settings.count)
  if (recent.length === 0) return <p className="pds-hint">No notes yet.</p>
  return (
    <ul className="grid gap-1">
      {recent.map((page) => (
        <li key={page.id}>
          <PageLink page={page} />
        </li>
      ))}
    </ul>
  )
}

/** Plain, so that it is ready at once. */
function CaptureWidget() {
  const id = useId()
  const { refresh } = useDeck()
  const [text, setText] = useState('')
  const [done, setDone] = useState(false)
  const { busy, error, run } = useAction()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      await runCommand('notes_add', { text })
      setText('')
      setDone(true)
      await refresh()
    })
  }
  return (
    <form onSubmit={submit} className="grid gap-3">
      <label htmlFor={id} className="pds-label">
        New note
      </label>
      <textarea
        id={id}
        className="pds-input pds-textarea"
        rows={3}
        maxLength={MAX_TEXT}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setDone(false)
        }}
      />
      <ErrorMessage error={error} />
      <div className="flex items-center gap-3">
        <button
          type="submit"
          className="pds-button pds-button-primary"
          disabled={busy || !text.trim()}
        >
          {busy ? 'Adding…' : 'Add note'}
        </button>
        <span className="pds-hint" role="status">
          {done && 'Added.'}
        </span>
      </div>
    </form>
  )
}

/** Chooses a tag for a widget. */
function TagPicker({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (value: string) => void
}) {
  const { data } = usePages()
  const tags = data?.tags ?? []
  return (
    <select
      id={id}
      className="pds-input"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">All notes</option>
      {value !== '' && !tags.some((tag) => tag.id === value) && (
        <option value={value}>{data ? 'Deleted' : 'Loading…'}</option>
      )}
      {tags.map(({ id, path }) => (
        <option key={id} value={id}>
          {path}
        </option>
      ))}
    </select>
  )
}

/** Chooses a note for a widget. */
function NotePicker({
  id,
  value,
  onChange,
  required,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  required: boolean
}) {
  const { data } = usePages()
  const pages = inTree(data?.pages ?? [])
  return (
    <select
      id={id}
      className="pds-input"
      required={required}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {value === '' && <option value="">Choose…</option>}
      {value !== '' && !pages.some((page) => page.id === value) && (
        <option value={value}>{data ? 'Deleted' : 'Loading…'}</option>
      )}
      {pages.map(({ id, title, depth }) => (
        <option key={id} value={id}>
          {'\u2003'.repeat(depth) + title}
        </option>
      ))}
    </select>
  )
}

export default {
  widgets: {
    notes: NotesWidget,
    note_pinned: PinnedWidget,
    notes_recent: RecentWidget,
    note_capture: CaptureWidget,
  },
  screen: { name: 'notes', title: 'Notes', component: NotesScreen, wide: true },
  results: { note: { label: 'Note', address: addressOf } },
  dayPage: { label: 'Daily note', address: (date) => addressOf(dailyId(date)) },
  exportFiles: (records, pictures) =>
    writeVault(
      exportedNotes(records),
      new Map([...pictures].map(([id, path]) => [id, `../${path}`])),
    ).map(({ path, text }) => ({ path: `notes/${path}`, text })),
  editors: { note: NotePicker, note_tag: TagPicker },
  linkTargets: {
    label: 'Or a note',
    create: (title) => {
      const id = crypto.randomUUID()
      const done = runCommand('notes_add', { id, title: title.slice(0, MAX_TITLE) })
      return { address: addressOf(id), done: done.then(askToRefresh) }
    },
    load: async () => {
      const input = { outline: true }
      const { pages } = await runCommand<{ pages: { id: string; title: string }[] }>(
        'notes_list',
        input,
      )
      return pages.map(({ id, title }) => ({ title, address: addressOf(id) }))
    },
  },
  quickAdd: [
    {
      label: 'Add note',
      order: 2,
      maxLength: MAX_TEXT,
      add: (text) => runCommand('notes_add', { text }),
    },
  ],
} satisfies ModuleUi
