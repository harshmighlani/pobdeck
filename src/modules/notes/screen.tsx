import { PanelLeft } from 'lucide-react'
import { ErrorMessage } from '../../app/action.js'
import { SHARE_PATH } from '../../shared/share.js'
import { useRemembered } from '../../app/remembered.js'
import { NoteList } from './note-list.js'
import { NotePage } from './note-page.js'
import { isView, usePages } from './notes.js'
import { SharedNote } from './shared-note.js'
import { NewNote, Sidebar } from './sidebar.js'

export function NotesScreen({ path }: { path: string }) {
  const { data, error } = usePages()
  const [hidden, setHidden] = useRemembered('notes-sidebar-hidden', false)
  if (!data) return <ErrorMessage error={error} />
  const { pages, tags } = data
  return (
    <>
      <ErrorMessage error={error} />
      <div
        className="deck-notes"
        data-open={path ? true : undefined}
        data-hidden={hidden || undefined}
      >
        <div className="deck-notes-side">
          <div className="deck-notes-tools">
            <button
              type="button"
              className="pds-button pds-button-sm pds-icon-button deck-toggle deck-sidebar-toggle"
              aria-label="List of notes"
              title="List of notes"
              aria-pressed={!hidden}
              onClick={() => setHidden(!hidden)}
            >
              <PanelLeft aria-hidden="true" />
            </button>
            <NewNote tags={tags} current={path} />
          </div>
          <Sidebar pages={pages} tags={tags} current={path} />
        </div>
        {path.startsWith(SHARE_PATH) ? (
          <SharedNote key={path} path={path} />
        ) : isView(path) ? (
          <NoteList key={path} view={path} tags={tags} />
        ) : (
          <NotePage key={path} id={path} pages={pages} tags={tags} />
        )}
      </div>
    </>
  )
}
