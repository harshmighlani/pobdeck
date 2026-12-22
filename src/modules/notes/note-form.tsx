import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Field } from '../../app/fields.js'
import { settingEditors } from '../../app/modules.js'
import { PageIconInput } from '../../app/page-icon.js'
import { RichTextInput } from '../../app/rich-text-input.js'
import { MAX_TEXT, MAX_TITLE } from './limits.js'
import { inTree, usePages, type Note, type NoteFields } from './notes.js'

interface Draft {
  fields: NoteFields
  /** The version that was opened, so that a change made meanwhile is noticed when saving. */
  version: number | undefined
}

/** What has been typed and not saved, in case the owner goes to another page and comes back. */
const drafts = new Map<string, Draft>()
export const hasDraft = (key: string) => drafts.has(key)

window.addEventListener('beforeunload', (event) => {
  if (drafts.size > 0) event.preventDefault()
})

const EMPTY: NoteFields = { text: '', title: '', parent: null, icon: '', cover: null }

/** Writes a new note, or changes `note`. */
export function NoteForm({
  draftKey,
  note,
  start,
  autoFocus = false,
  onDone,
}: {
  draftKey: string
  note?: Note
  start?: Partial<NoteFields>
  autoFocus?: boolean
  /** With the saved note, or nothing if it was cancelled. */
  onDone: (saved?: Note) => void
}) {
  const { refresh } = useDeck()
  const [draft, setDraft] = useState<Draft>(
    () =>
      drafts.get(draftKey) ?? {
        fields: note
          ? {
              text: note.text,
              title: note.title,
              parent: note.parent,
              icon: note.icon,
              cover: note.cover,
            }
          : { ...EMPTY, ...start },
        version: note?.version,
      },
  )
  const { busy, error, run } = useAction()
  const { fields, version } = draft
  const Cover = settingEditors.image

  function change(changes: Partial<NoteFields>) {
    // The editor can report a change after the form has last been drawn.
    setDraft((latest) => {
      const next = { ...latest, fields: { ...latest.fields, ...changes } }
      drafts.set(draftKey, next)
      return next
    })
  }

  function finish(saved?: Note) {
    drafts.delete(draftKey)
    onDone(saved)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      const { note: saved } = note
        ? await runCommand<{ note: Note }>('notes_update', { id: note.id, version, ...fields })
        : await runCommand<{ note: Note }>('notes_add', fields)
      drafts.delete(draftKey)
      await refresh()
      finish(saved)
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="Title, if you want one">
        {(id) => (
          <input
            id={id}
            className="pds-input"
            maxLength={MAX_TITLE}
            value={fields.title}
            onChange={(event) => change({ title: event.target.value })}
          />
        )}
      </Field>
      <RichTextInput
        label="Note"
        value={fields.text}
        onChange={(text) => change({ text })}
        maxLength={MAX_TEXT}
        autoFocus={autoFocus}
      />
      <details>
        <summary className="deck-summary">Icon, cover and place</summary>
        <div className="grid gap-4 pt-3">
          <Field label="Icon">
            {(id) => (
              <PageIconInput id={id} value={fields.icon} onChange={(icon) => change({ icon })} />
            )}
          </Field>
          <Field label="Inside">
            {(id) => (
              <ParentPicker
                id={id}
                child={note?.id}
                value={fields.parent}
                onChange={(parent) => change({ parent })}
              />
            )}
          </Field>
          {Cover && (
            <Field label="Cover">
              {(id) => (
                <Cover
                  id={id}
                  value={fields.cover ?? ''}
                  onChange={(cover) => change({ cover: cover || null })}
                  required={false}
                />
              )}
            </Field>
          )}
        </div>
      </details>
      <ErrorMessage error={error} />
      <div className="flex gap-2">
        <button
          type="submit"
          className="pds-button pds-button-primary"
          disabled={
            busy || !(fields.text.trim() || fields.title.trim()) || fields.text.length > MAX_TEXT
          }
        >
          {busy ? 'Saving…' : note ? 'Save' : 'Add note'}
        </button>
        <button type="button" className="pds-button" onClick={() => finish()}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function ParentPicker({
  id,
  child,
  value,
  onChange,
}: {
  id: string
  child: string | undefined
  value: string | null
  onChange: (value: string | null) => void
}) {
  const { data } = usePages()
  const tree = inTree(data?.pages ?? [])
  // A page cannot go inside itself, nor inside the ones it holds, which follow it.
  const own = tree.findIndex((page) => page.id === child)
  const following = tree.slice(own + 1)
  const next = following.findIndex(({ depth }) => depth <= (tree[own]?.depth ?? 0))
  const held = own < 0 ? 0 : 1 + (next < 0 ? following.length : next)
  const allowed = tree.toSpliced(Math.max(own, 0), held)
  return (
    <select
      id={id}
      className="pds-input"
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value || null)}
    >
      <option value="">No other note</option>
      {value !== null && !allowed.some((page) => page.id === value) && (
        <option value={value}>{data ? 'Deleted' : 'Loading…'}</option>
      )}
      {allowed.map(({ id, title, depth }) => (
        <option key={id} value={id}>
          {'\u2003'.repeat(depth) + title}
        </option>
      ))}
    </select>
  )
}
