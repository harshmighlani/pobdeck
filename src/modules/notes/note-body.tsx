import { Markdown } from '../../app/markdown.js'
import { PageIcon } from '../../app/page-icon.js'
import type { Note } from './notes.js'

/** A note as it is read: its cover, name and text. */
export function NoteBody({ note }: { note: Note }) {
  return (
    <>
      {note.cover && <img className="deck-cover" src={`/files/images/${note.cover}`} alt="" />}
      {(note.title || note.icon) && (
        <h2 className="pds-dialog-title deck-note-title">
          <PageIcon icon={note.icon} />
          {note.title}
        </h2>
      )}
      {note.text && <Markdown text={note.text} />}
    </>
  )
}
