import { X } from 'lucide-react'
import { useId, useState } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { ColourLabel } from '../../app/fields.js'
import { viewOf, type Tag } from './notes.js'
import type { NoteSession } from './saving.js'
import { useSessionState } from './session.js'

/** Changes notes without changing their words, then shows the result everywhere. */
export function useOrganise() {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const organise = (notes: string[], changes: object) =>
    run(async () => {
      await runCommand('notes_organise', { action: 'change', notes, ...changes })
      await refresh()
    })
  return { busy, error, organise }
}

/** The tags of the open note, under its title. */
export function NoteTags({
  session,
  tags,
  all,
}: {
  session: NoteSession
  /** Those the note has. */
  tags: string[]
  all: Tag[]
}) {
  const { saved, start } = useSessionState(session)
  const { busy, error, organise } = useOrganise()
  // A new note is not on the deck yet, so its tags wait and are sent along with it.
  const shown = saved ? tags : ((start as { tags?: string[] }).tags ?? [])
  const change = async (next: string[], changes: object) => {
    if (!saved) return session.startWith({ tags: next })
    await session.save()
    await organise([session.id], changes)
  }
  return (
    <div className="deck-note-tags">
      <ul className="contents" aria-label="Tags">
        {shown.map((path) => {
          const tag = all.find((one) => one.path === path)
          return (
            <li key={path} className="deck-tag">
              <ColourLabel colour={tag?.colour ?? 'grey'}>
                {tag ? <a href={viewOf(`tag:${tag.id}`)}>{path}</a> : path}
              </ColourLabel>
              <button
                type="button"
                aria-label={`Remove the tag ${path}`}
                disabled={busy}
                onClick={() =>
                  void change(
                    shown.filter((one) => one !== path),
                    { removeTags: [path] },
                  )
                }
              >
                <X aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      <TagBox
        all={all.filter(({ path }) => !shown.includes(path))}
        disabled={busy}
        onAdd={(path) => void change([...new Set([...shown, path])], { addTags: [path] })}
      />
      <ErrorMessage error={error} />
    </div>
  )
}

/** A box to choose a tag or name a new one. */
export function TagBox({
  all,
  disabled,
  onAdd,
}: {
  all: Tag[]
  disabled: boolean
  onAdd: (path: string) => void
}) {
  const list = useId()
  const [text, setText] = useState('')
  const add = () => {
    const path = text.replace(/^\s*#/, '').trim()
    setText('')
    if (path) onAdd(path)
  }
  return (
    <>
      <input
        className="deck-tag-input"
        aria-label="Add a tag"
        placeholder="Add a tag"
        list={list}
        maxLength={200}
        value={text}
        disabled={disabled}
        onChange={(event) => {
          const { value } = event.target
          // A choice from the list arrives whole, not a letter at a time.
          const isChoice = 'inputType' in event.nativeEvent === false
          if (isChoice && all.some(({ path }) => path === value)) {
            setText('')
            onAdd(value)
          } else setText(value)
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== ',')) return
          event.preventDefault()
          add()
        }}
        onBlur={add}
      />
      <datalist id={list}>
        {all.map(({ id, path }) => (
          <option key={id} value={path} />
        ))}
      </datalist>
    </>
  )
}
