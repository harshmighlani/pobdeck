import { useId, useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { Field } from '../../app/fields.js'
import { MarkdownInput } from '../../app/markdown-input.js'
import { Markdown } from '../../app/markdown.js'
import { describe, describeDate, formatTime } from '../../app/format.js'
import type { Status } from '../../shared/tracker.js'
import { saveItem, STATUS_NAMES, StatusLabel, type Item, type ItemFields } from './items.js'

export function ItemDialog({
  item,
  groups,
  onClose,
}: {
  /** Left out to add one. */
  item: Item | undefined
  groups: string[]
  onClose: () => void
}) {
  const [editing, setEditing] = useState(item === undefined)
  const title = item === undefined ? 'Track something' : editing ? 'Edit item' : item.title
  return (
    <Dialog title={title} onClose={onClose}>
      {(close) =>
        item && !editing ? (
          <ItemView item={item} edit={() => setEditing(true)} close={close} />
        ) : (
          <ItemForm item={item} groups={groups} close={close} />
        )
      }
    </Dialog>
  )
}

function ItemView({ item, edit, close }: { item: Item; edit: () => void; close: () => void }) {
  const { refresh, today } = useDeck()
  const { busy, error, run } = useAction()
  const { id, version } = item

  const finish = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action()
      await refresh()
      close()
    })

  return (
    <div className="grid gap-4">
      {item.headline && <p className="break-words">{item.headline}</p>}
      <p className="pds-hint flex flex-wrap gap-x-4 gap-y-1">
        <StatusLabel status={item.status} />
        <span>{item.group}</span>
        {item.date && <span>{describeDate(item.date, today)}</span>}
      </p>
      {item.details && (
        <section className="grid gap-1">
          <h3 className="pds-label">Details</h3>
          <Markdown text={item.details} />
        </section>
      )}
      {(item.source || item.url) && (
        <section className="grid gap-1">
          <h3 className="pds-label">Source</h3>
          {item.source && <p className="break-words">{item.source}</p>}
          {item.url && (
            <a
              className="deck-link break-words"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {new URL(item.url).host}
            </a>
          )}
        </section>
      )}
      {item.request && <CopyRequest key={item.request} request={item.request} />}
      <p className="pds-hint break-words">
        Updated {formatTime(item.updatedAt)} by {describe(item.updatedBy)}
      </p>
      <ErrorMessage error={error} />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="pds-button pds-button-primary"
          disabled={busy}
          onClick={() =>
            finish(() =>
              saveItem({ id, version, status: item.status === 'done' ? 'watching' : 'done' }),
            )
          }
        >
          {item.status === 'done' ? 'Track again' : 'Mark as done'}
        </button>
        <button type="button" className="pds-button pds-button-outline" onClick={edit}>
          Edit
        </button>
        <button
          type="button"
          className="pds-button"
          disabled={busy}
          onClick={() => finish(() => runCommand('tracker_delete', { id, version }))}
        >
          Delete
        </button>
      </div>
    </div>
  )
}

/** The deck cannot message an agent, so the owner copies the request to it. */
function CopyRequest({ request }: { request: string }) {
  const id = useId()
  const [text, setText] = useState(request)
  const [copied, setCopied] = useState(false)
  const { error, run } = useAction()

  const copy = () =>
    void run(async () => {
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        throw new Error('Your browser did not allow copying. Select the text and copy it instead.')
      }
      setCopied(true)
    })

  return (
    <section className="grid gap-2">
      <label htmlFor={id} className="pds-label">
        Ask your agent
      </label>
      <textarea
        id={id}
        className="pds-input pds-textarea"
        rows={3}
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          setCopied(false)
        }}
      />
      <ErrorMessage error={error} />
      <div className="flex items-center gap-3">
        <button type="button" className="pds-button pds-button-outline" onClick={copy}>
          Copy request
        </button>
        <span className="pds-hint" role="status">
          {copied && 'Copied. Paste it into your chat.'}
        </span>
      </div>
    </section>
  )
}

const NEW: ItemFields = {
  title: '',
  group: '',
  status: 'watching',
  headline: '',
  details: '',
  source: '',
  url: '',
  date: null,
  request: '',
}

function ItemForm({
  item: opened,
  groups,
  close,
}: {
  item: Item | undefined
  groups: string[]
  close: () => void
}) {
  // The version being edited stays fixed, so a change made meanwhile is noticed when saving.
  const [item] = useState(opened)
  const [form, setForm] = useState<ItemFields>(() => {
    const { title, group, status, headline, details, source, url, date, request } = item ?? NEW
    return { title, group, status, headline, details, source, url, date, request }
  })
  const [start] = useState(() => JSON.stringify(form))
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const groupList = useId()
  const set = (changed: Partial<ItemFields>) => setForm({ ...form, ...changed })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (item && JSON.stringify(form) === start) return close()
    void run(async () => {
      await saveItem({ ...form, ...(item && { id: item.id, version: item.version }) })
      await refresh()
      close()
    })
  }

  const text = (name: 'title' | 'group' | 'headline' | 'source', label: string, max: number) => (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          className="pds-input"
          required={name === 'title' || name === 'group'}
          maxLength={max}
          list={name === 'group' ? groupList : undefined}
          value={form[name]}
          onChange={(event) => set({ [name]: event.target.value })}
        />
      )}
    </Field>
  )
  return (
    <form onSubmit={submit} className="grid gap-4">
      {text('title', 'Title', 100)}
      {text('headline', 'Where it stands', 200)}
      <div className="grid gap-4 sm:grid-cols-2">
        {text('group', 'Group', 50)}
        <datalist id={groupList}>
          {groups.map((group) => (
            <option key={group} value={group} />
          ))}
        </datalist>
        <Field label="Status">
          {(id) => (
            <select
              id={id}
              className="pds-input"
              value={form.status}
              onChange={(event) => set({ status: event.target.value as Status })}
            >
              {Object.entries(STATUS_NAMES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Next date">
          {(id) => (
            <input
              id={id}
              type="date"
              className="pds-input"
              value={form.date ?? ''}
              onChange={(event) => set({ date: event.target.value || null })}
            />
          )}
        </Field>
        {text('source', 'Source', 200)}
      </div>
      <Field label="Details">
        {(id) => (
          <MarkdownInput
            id={id}
            rows={4}
            maxLength={4000}
            value={form.details}
            onChange={(details) => set({ details })}
          />
        )}
      </Field>
      <Field label="Link">
        {(id) => (
          <input
            id={id}
            type="url"
            className="pds-input"
            placeholder="https://"
            value={form.url}
            onChange={(event) => set({ url: event.target.value })}
          />
        )}
      </Field>
      <Field label="Request to copy to your agent">
        {(id) => (
          <textarea
            id={id}
            className="pds-input pds-textarea"
            rows={2}
            maxLength={1000}
            value={form.request}
            onChange={(event) => set({ request: event.target.value })}
          />
        )}
      </Field>
      <ErrorMessage error={error} />
      <button
        type="submit"
        className="pds-button pds-button-primary justify-self-start"
        disabled={busy}
      >
        {busy ? 'Saving…' : item ? 'Save' : 'Track it'}
      </button>
    </form>
  )
}
