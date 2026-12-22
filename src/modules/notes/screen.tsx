import { PanelLeft } from 'lucide-react'
import { ErrorMessage } from '../../app/action.js'
import { useCommand } from '../../app/deck.js'
import { formatTime } from '../../app/format.js'
import { PageIcon } from '../../app/page-icon.js'
import { useRemembered } from '../../app/remembered.js'
import { withoutMarks } from '../../shared/markdown.js'
import { ImportButton } from './import.js'
import { NotePage } from './note-page.js'
import { addressOf, usePages, type Note } from './notes.js'
import { Sidebar } from './sidebar.js'

export function NotesScreen({ path }: { path: string }) {
  const { data, error } = usePages()
  const [hidden, setHidden] = useRemembered('notes-sidebar-hidden', false)
  if (!data) return <ErrorMessage error={error} />
  const { pages } = data
  return (
    <>
      <ErrorMessage error={error} />
      <div
        className="deck-notes"
        data-open={path ? true : undefined}
        data-hidden={hidden || undefined}
      >
        <button
          type="button"
          className="pds-button pds-button-sm deck-format deck-toggle deck-sidebar-toggle"
          aria-label="List of notes"
          title="List of notes"
          aria-pressed={!hidden}
          onClick={() => setHidden(!hidden)}
        >
          <PanelLeft aria-hidden="true" />
        </button>
        <Sidebar pages={pages} current={path} />
        {path ? <NotePage key={path} id={path} pages={pages} /> : <Start />}
      </div>
    </>
  )
}

/** What was written lately, for when no note is open. */
function Start() {
  const { data, error } = useCommand<{ notes: Note[] }>('notes_list', { limit: 12 })
  return (
    <div className="deck-notes-start">
      <ErrorMessage error={error} />
      <h2 className="pds-dialog-title">Recent notes</h2>
      {data?.notes.length === 0 && (
        <p>Nothing here yet. Start a note, or bring some in from another app.</p>
      )}
      <ul className="deck-note-cards">
        {data?.notes.map((note) => (
          <li key={note.id}>
            <NoteCard note={note} />
          </li>
        ))}
      </ul>
      <ImportButton />
    </div>
  )
}

/** The name and first lines of a note, to open it by. */
export function NoteCard({ note }: { note: Note }) {
  const words = withoutMarks(note.text).trim()
  const [first = '', ...rest] = words.split('\n')
  const title = note.title || first || 'Untitled'
  const start = (note.title ? words : rest.join('\n').trim()).slice(0, 300)
  return (
    <a href={addressOf(note.id)} className="pds-card deck-note-card">
      <span className="deck-note-card-title">
        <PageIcon icon={note.icon} />
        <span>{title}</span>
      </span>
      {start && <span className="deck-note-card-text">{start}</span>}
      <span className="pds-hint">{formatTime(note.updatedAt)}</span>
    </a>
  )
}
