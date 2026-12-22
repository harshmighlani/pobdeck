import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { MarkdownInput } from '../../app/markdown-input.js'
import { Field } from '../../app/fields.js'
import { RepeatFields } from '../../app/repeat-fields.js'
import {
  PRIORITIES,
  updateTask,
  type Category,
  type Column,
  type Priority,
  type Subtask,
  type Task,
} from './tasks.js'

const values = ({ title, notes, column, category, due, priority, subtasks, repeat }: Task) => ({
  title,
  notes,
  column,
  category,
  due,
  priority,
  subtasks,
  repeat: repeat && { every: repeat.every, unit: repeat.unit, weekdays: repeat.weekdays },
})
type Values = ReturnType<typeof values>

export function TaskDialog({
  task: opened,
  columns,
  categories,
  onClose,
}: {
  task: Task
  columns: Column[]
  categories: Category[]
  onClose: () => void
}) {
  // The version being edited stays fixed, so a change made meanwhile is noticed when saving.
  const [task] = useState(opened)
  const before = values(task)
  const [form, setForm] = useState<Values>(before)
  /** A step typed but not added with its button. Saving adds it. */
  const [step, setStep] = useState('')
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const set = (changed: Partial<Values>) => setForm({ ...form, ...changed })

  // Only what changed, so that saving a title does not restart a repeat or move the task.
  const wanted = { ...form, subtasks: withStep(form.subtasks, step) }
  const changed = Object.fromEntries(
    Object.entries(wanted).filter(
      ([name, value]) => JSON.stringify(value) !== JSON.stringify(before[name as keyof Values]),
    ),
  )

  const finish = (action: () => Promise<unknown>, close: () => void) =>
    run(async () => {
      await action()
      await refresh()
      close()
    })
  function submit(event: FormEvent, close: () => void) {
    event.preventDefault()
    if (Object.keys(changed).length === 0) close()
    else void finish(() => updateTask(task, changed), close)
  }

  return (
    <Dialog title="Edit task" onClose={onClose}>
      {(close) => (
        <form onSubmit={(event) => submit(event, close)} className="grid gap-4">
          <Field label="Title">
            {(id) => (
              <input
                id={id}
                className="pds-input"
                required
                maxLength={200}
                value={form.title}
                onChange={(event) => set({ title: event.target.value })}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Due">
              {(id) => (
                <input
                  id={id}
                  type="date"
                  className="pds-input"
                  value={form.due ?? ''}
                  onChange={(event) => {
                    const due = event.target.value || null
                    // A repeat counts from the date, so it stops without one.
                    set(due ? { due } : { due, repeat: null })
                  }}
                />
              )}
            </Field>
            <Field label="Priority">
              {(id) => (
                <select
                  id={id}
                  className="pds-input"
                  value={form.priority}
                  onChange={(event) => set({ priority: event.target.value as Priority })}
                >
                  {Object.entries(PRIORITIES).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Column">
              {(id) => (
                <select
                  id={id}
                  className="pds-input"
                  value={form.column}
                  onChange={(event) => set({ column: event.target.value })}
                >
                  {columns.map(({ id: value, name }) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Category">
              {(id) => (
                <select
                  id={id}
                  className="pds-input"
                  value={form.category ?? ''}
                  onChange={(event) => set({ category: event.target.value || null })}
                >
                  <option value="">None</option>
                  {categories.map(({ id: value, name }) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          {!task.done && (
            <RepeatFields repeat={form.repeat} onChange={(repeat) => set({ repeat })} />
          )}
          <Field label="Notes">
            {(id) => (
              <MarkdownInput
                id={id}
                rows={4}
                maxLength={4000}
                value={form.notes}
                onChange={(notes) => set({ notes })}
                startWithPreview
              />
            )}
          </Field>
          <Subtasks
            subtasks={form.subtasks}
            onChange={(subtasks) => set({ subtasks })}
            text={step}
            setText={setStep}
          />
          <ErrorMessage error={error} />
          <div className="flex gap-2">
            <button type="submit" className="pds-button pds-button-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="pds-button"
              disabled={busy}
              onClick={() =>
                void finish(
                  () =>
                    runCommand('tasks_delete', { tasks: [{ id: task.id, version: task.version }] }),
                  close,
                )
              }
            >
              Delete
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

const withStep = (subtasks: Subtask[], text: string) =>
  text.trim() ? [...subtasks, { text: text.trim(), done: false }] : subtasks

function Subtasks({
  subtasks,
  onChange,
  text,
  setText,
}: {
  subtasks: Subtask[]
  onChange: (subtasks: Subtask[]) => void
  text: string
  setText: (text: string) => void
}) {
  const add = () => {
    onChange(withStep(subtasks, text))
    setText('')
  }

  return (
    <fieldset className="grid gap-2">
      <legend className="pds-label mb-2">Steps</legend>
      {subtasks.map((subtask, index) => (
        <div key={index} className="flex items-center gap-2">
          <input
            type="checkbox"
            className="deck-checkbox"
            aria-label={`Done: ${subtask.text}`}
            checked={subtask.done}
            onChange={(event) =>
              onChange(subtasks.with(index, { ...subtask, done: event.target.checked }))
            }
          />
          <input
            className="pds-input"
            aria-label={`Step ${index + 1}`}
            required
            maxLength={200}
            value={subtask.text}
            onChange={(event) =>
              onChange(subtasks.with(index, { ...subtask, text: event.target.value }))
            }
          />
          <button
            type="button"
            className="pds-button pds-button-sm"
            aria-label={`Remove step ${index + 1}`}
            onClick={() => onChange(subtasks.toSpliced(index, 1))}
          >
            Remove
          </button>
        </div>
      ))}
      <div className="flex gap-2">
        <input
          className="pds-input"
          aria-label="New step"
          placeholder="New step"
          maxLength={200}
          value={text}
          onChange={(event) => setText(event.target.value)}
          // Enter adds the step instead of saving the whole task.
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            add()
          }}
        />
        <button
          type="button"
          className="pds-button pds-button-outline"
          disabled={!text.trim() || subtasks.length >= 100}
          onClick={add}
        >
          Add
        </button>
      </div>
    </fieldset>
  )
}
