import { useState, type FormEvent, type ReactNode } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { COLOUR_NAMES } from '../../app/fields.js'
import type { LabelColour } from '../../shared/colours.js'
import type { Category, Column } from './tasks.js'

/** Changes save as they are made, like the rest of the board. */
export function SetupDialog({
  columns,
  categories,
  onClose,
}: {
  columns: Column[]
  categories: Category[]
  onClose: () => void
}) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const save = (command: string, input: object) =>
    run(async () => {
      await runCommand(command, input)
      await refresh()
    })
  const open = columns.filter(({ done }) => !done)

  return (
    <Dialog title="Columns and categories" onClose={onClose}>
      {() => (
        <>
          <ErrorMessage error={error} />
          <section className="grid gap-3">
            <h3 className="pds-label">Columns</h3>
            <ul className="grid gap-2">
              {columns.map(({ id, version, name, done }, index) => (
                <NamedRow
                  key={`${id} ${version}`}
                  name={name}
                  kind="column"
                  busy={busy}
                  rename={(value) =>
                    void save('task_column_edit', { action: 'update', id, version, name: value })
                  }
                  remove={
                    done || open.length === 1
                      ? undefined
                      : () => void save('task_column_edit', { action: 'delete', id, version })
                  }
                >
                  <button
                    type="button"
                    className="pds-button pds-button-sm"
                    aria-label={`Move ${name} earlier`}
                    disabled={busy || index === 0}
                    onClick={() =>
                      void save('task_column_edit', {
                        action: 'update',
                        id,
                        version,
                        position: index - 1,
                      })
                    }
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="pds-button pds-button-sm"
                    aria-label={`Move ${name} later`}
                    disabled={busy || index === columns.length - 1}
                    onClick={() =>
                      void save('task_column_edit', {
                        action: 'update',
                        id,
                        version,
                        position: index + 1,
                      })
                    }
                  >
                    ↓
                  </button>
                </NamedRow>
              ))}
            </ul>
            <AddNamed
              label="New column"
              busy={busy}
              add={(name) => save('task_column_edit', { action: 'add', name })}
            />
            <p className="pds-hint">
              Tasks in “{columns.find(({ done }) => done)?.name}” count as done. If you delete a
              column, its tasks move to the first one.
            </p>
          </section>
          <section className="grid gap-3">
            <h3 className="pds-label">Categories</h3>
            <ul className="grid gap-2">
              {categories.map(({ id, version, name, colour }) => (
                <NamedRow
                  key={`${id} ${version}`}
                  name={name}
                  kind="category"
                  busy={busy}
                  rename={(value) =>
                    void save('task_category_edit', { action: 'update', id, version, name: value })
                  }
                  remove={() => void save('task_category_edit', { action: 'delete', id, version })}
                >
                  <select
                    className="pds-input deck-colour-choice"
                    aria-label={`Colour of ${name}`}
                    value={colour}
                    disabled={busy}
                    onChange={(event) =>
                      void save('task_category_edit', {
                        action: 'update',
                        id,
                        version,
                        colour: event.target.value as LabelColour,
                      })
                    }
                  >
                    {Object.entries(COLOUR_NAMES).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </NamedRow>
              ))}
            </ul>
            <AddNamed
              label="New category"
              busy={busy}
              add={(name) => save('task_category_edit', { action: 'add', name })}
            />
          </section>
        </>
      )}
    </Dialog>
  )
}

function NamedRow({
  name,
  kind,
  busy,
  rename,
  remove,
  children,
}: {
  name: string
  kind: string
  busy: boolean
  rename: (name: string) => void
  remove: (() => void) | undefined
  children: ReactNode
}) {
  const [text, setText] = useState(name)
  const changed = text.trim() !== '' && text.trim() !== name

  function submit(event: FormEvent) {
    event.preventDefault()
    if (changed) rename(text)
  }

  return (
    <li>
      <form onSubmit={submit} className="flex flex-wrap items-center gap-1">
        <input
          className="pds-input deck-name-input"
          aria-label={`Name of the ${name} ${kind}`}
          maxLength={50}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {changed && (
          <button
            type="submit"
            className="pds-button pds-button-sm pds-button-primary"
            disabled={busy}
          >
            Rename
          </button>
        )}
        {children}
        {remove && (
          <button
            type="button"
            className="pds-button pds-button-sm"
            aria-label={`Delete the ${name} ${kind}`}
            disabled={busy}
            onClick={remove}
          >
            Delete
          </button>
        )}
      </form>
    </li>
  )
}

function AddNamed({
  label,
  busy,
  add,
}: {
  label: string
  busy: boolean
  add: (name: string) => Promise<void>
}) {
  const [name, setName] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    void add(name).then(() => setName(''))
  }

  return (
    <form onSubmit={submit} className="flex gap-2">
      <input
        className="pds-input"
        aria-label={label}
        placeholder={label}
        maxLength={50}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <button
        type="submit"
        className="pds-button pds-button-outline"
        disabled={busy || !name.trim()}
      >
        Add
      </button>
    </form>
  )
}
