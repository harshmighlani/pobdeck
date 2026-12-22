import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useCommand, useDeck } from '../../app/deck.js'
import { describe, formatTime } from '../../app/format.js'
import { Markdown } from '../../app/markdown.js'
import { PageIcon } from '../../app/page-icon.js'
import { fileName, readFile, writeFile } from './files.js'
import { MAX_TEXT } from './limits.js'
import { hasDraft, NoteForm } from './note-form.js'
import { addressOf, inTree, pagesAround, usePages, type Note, type Page } from './notes.js'

const go = (id: string) => {
  window.location.hash = addressOf(id)
}

export function NotesScreen({ path }: { path: string }) {
  const { data, error } = usePages()
  if (!data) return <ErrorMessage error={error} />
  const { pages } = data
  const chosen = pages.find(({ id }) => id === path)
  return (
    <>
      <ErrorMessage error={error} />
      <div className="deck-notes" data-open={path ? true : undefined}>
        <nav className="pds-card grid content-start gap-3" aria-label="Notes">
          <h2 className="pds-card-title">
            <a href="#/notes">All notes</a>
          </h2>
          {pages.length === 0 && <p className="pds-hint">No notes yet.</p>}
          <ul className="deck-tree">
            {inTree(pages).map((page) => (
              <li key={page.id} data-depth={Math.min(page.depth, 4)}>
                <PageLink page={page} current={page.id === path} />
              </li>
            ))}
          </ul>
        </nav>
        {chosen ? (
          <OpenPage key={path} id={path} pages={pages} />
        ) : path ? (
          <p className="pds-card">
            This note is not on the deck. It may be in the trash, under History.
          </p>
        ) : (
          <Start />
        )}
      </div>
    </>
  )
}

export function PageLink({ page, current = false }: { page: Page; current?: boolean }) {
  return (
    <a
      href={addressOf(page.id)}
      className="deck-page-link"
      aria-current={current ? 'page' : undefined}
    >
      <PageIcon icon={page.icon || 'note'} />
      <span>{page.title}</span>
    </a>
  )
}

/** Adds a note and brings in files. */
function Start() {
  return (
    <div className="pds-card pds-card-lg grid content-start gap-4">
      <AddNote draftKey="new" />
      <ImportButton />
    </div>
  )
}

/** A button that becomes the form for a new note. */
export function AddNote({
  draftKey,
  parent = null,
  label = 'Write a note',
}: {
  draftKey: string
  parent?: string | null
  label?: string
}) {
  const [open, setOpen] = useState(() => hasDraft(draftKey))
  if (!open) {
    return (
      <button
        type="button"
        className="pds-button pds-button-outline justify-self-start"
        onClick={() => setOpen(true)}
      >
        {label}
      </button>
    )
  }
  return (
    <NoteForm
      draftKey={draftKey}
      start={{ parent }}
      autoFocus
      onDone={(saved) => {
        setOpen(false)
        if (saved && draftKey.startsWith('new')) go(saved.id)
      }}
    />
  )
}

function ImportButton() {
  const input = useRef<HTMLInputElement>(null)
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const [done, setDone] = useState('')

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    // So that choosing the same file again counts as a change.
    event.target.value = ''
    setDone('')
    void run(async () => {
      const read = await Promise.all(
        files.map(async (file) => ({ name: file.name, ...readFile(file.name, await file.text()) })),
      )
      const long = read.find(({ text }) => text.length > MAX_TEXT)
      if (long) {
        throw new Error(
          `${long.name} is too long. A note can be up to ${MAX_TEXT.toLocaleString()} characters, so nothing was added.`,
        )
      }
      let added = 0
      try {
        for (const { title, text } of read) {
          await runCommand('notes_add', { title, text })
          added++
        }
      } finally {
        if (added > 0) {
          setDone(added === 1 ? 'Added 1 note.' : `Added ${added} notes.`)
          await refresh()
        }
      }
    })
  }

  return (
    <div className="grid gap-2">
      <input
        ref={input}
        type="file"
        accept=".md,.markdown,.txt"
        multiple
        hidden
        onChange={choose}
      />
      <button
        type="button"
        className="pds-button justify-self-start"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? 'Adding…' : 'Import Markdown files'}
      </button>
      <p className="pds-hint" role="status">
        {done}
      </p>
      <ErrorMessage error={error} />
    </div>
  )
}

function OpenPage({ id, pages }: { id: string; pages: Page[] }) {
  const { refresh } = useDeck()
  const { data, error: loadError } = useCommand<{ notes: Note[] }>('notes_list', { id })
  const { data: linked } = useCommand<{ results: { type: string; id: string }[] }>('search', {
    query: addressOf(id),
    limit: 20,
  })
  const [editing, setEditing] = useState(() => hasDraft(id))
  const editButton = useRef<HTMLButtonElement>(null)
  const { busy, error, run } = useAction()

  // Return keyboard focus to the Edit button once it is back on the page.
  const wasEditing = useRef(false)
  useEffect(() => {
    if (wasEditing.current && !editing) editButton.current?.focus()
    wasEditing.current = editing
  }, [editing])

  const note = data?.notes[0]
  if (!note) return <ErrorMessage error={loadError} />
  const inside = pages.filter(({ parent }) => parent === id)
  const mentions = pages.filter((page) =>
    linked?.results.some(
      (result) => result.type === 'note' && result.id === page.id && page.id !== id,
    ),
  )

  const remove = () =>
    run(async () => {
      await runCommand('notes_delete', { id, version: note.version })
      window.location.hash = note.parent ? addressOf(note.parent) : '#/notes'
      await refresh()
    })

  function save() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([writeFile(note!)], { type: 'text/markdown' }))
    link.download = fileName(pages.find((page) => page.id === id)?.title ?? '')
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  return (
    <article className="pds-card pds-card-lg grid content-start gap-4">
      {pagesAround(pages, id).length > 0 && (
        <nav aria-label="Where this note is">
          <ol className="deck-trail">
            {pagesAround(pages, id).map((page) => (
              <li key={page.id}>
                <a className="deck-link" href={addressOf(page.id)}>
                  {page.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}
      <ErrorMessage error={loadError ?? error} />
      {editing ? (
        <NoteForm draftKey={id} note={note} onDone={() => setEditing(false)} />
      ) : (
        <>
          <NoteBody note={note} />
          <p className="pds-hint break-words">
            {note.version > 1 && 'Changed by '}
            {describe(note.updatedBy)} · {formatTime(note.updatedAt)}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              ref={editButton}
              type="button"
              className="pds-button pds-button-sm pds-button-outline"
              onClick={() => setEditing(true)}
            >
              Edit
            </button>
            <button type="button" className="pds-button pds-button-sm" onClick={save}>
              Save as a file
            </button>
            <button
              type="button"
              className="pds-button pds-button-sm"
              disabled={busy}
              onClick={() => void remove()}
            >
              {inside.length > 0 ? 'Delete with the notes inside' : 'Delete'}
            </button>
          </div>
        </>
      )}
      {inside.length > 0 && (
        <section className="grid gap-2">
          <h3 className="pds-label">Inside this note</h3>
          <ul className="grid gap-1">
            {inside.map((page) => (
              <li key={page.id}>
                <PageLink page={page} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!editing && <AddNote draftKey={`new:${id}`} parent={id} label="Add a note inside" />}
      {mentions.length > 0 && (
        <section className="grid gap-2">
          <h3 className="pds-label">Notes that link here</h3>
          <ul className="grid gap-1">
            {mentions.map((page) => (
              <li key={page.id}>
                <PageLink page={page} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  )
}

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
