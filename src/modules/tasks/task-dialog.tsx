import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { WEEKDAYS, type Unit, type Weekday } from '../../shared/dates.js'
import {
  PRIORITIES,
  updateTask,
  type Category,
  type Column,
  type Priority,
  type Subtask,
  type Task,
  type TaskRepeat,
} from './tasks.js'

const UNITS: Record<Unit, string> = {
  day: 'Daily',
  week: 'Weekly',
  month: 'Monthly',
  year: 'Yearly',
}
const DAY_NAMES: Record<Weekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
}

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
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const set = (changed: Partial<Values>) => setForm({ ...form, ...changed })

  // Only what changed, so that saving a title does not restart a repeat or move the task.
  const changed = Object.fromEntries(
    Object.entries(form).filter(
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
                  onChange={(event) => set({ due: event.target.value || null })}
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
              <textarea
                id={id}
                className="pds-input pds-textarea"
                rows={4}
                maxLength={4000}
                value={form.notes}
                onChange={(event) => set({ notes: event.target.value })}
              />
            )}
          </Field>
          <Subtasks subtasks={form.subtasks} onChange={(subtasks) => set({ subtasks })} />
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

export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className="pds-label">
        {label}
      </label>
      {children(id)}
    </div>
  )
}

function RepeatFields({
  repeat,
  onChange,
}: {
  repeat: TaskRepeat | null
  onChange: (repeat: TaskRepeat | null) => void
}) {
  return (
    <div className="grid gap-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Repeat">
          {(id) => (
            <select
              id={id}
              className="pds-input"
              value={repeat?.unit ?? ''}
              onChange={(event) =>
                onChange(
                  event.target.value === ''
                    ? null
                    : {
                        every: repeat?.every ?? 1,
                        unit: event.target.value as Unit,
                        weekdays: [],
                      },
                )
              }
            >
              <option value="">Never</option>
              {Object.entries(UNITS).map(([unit, label]) => (
                <option key={unit} value={unit}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        {repeat && (
          <Field label={`Every how many ${repeat.unit}s`}>
            {(id) => (
              <input
                id={id}
                type="number"
                className="pds-input"
                required
                min={1}
                max={365}
                value={repeat.every || ''}
                onChange={(event) => onChange({ ...repeat, every: Number(event.target.value) })}
              />
            )}
          </Field>
        )}
      </div>
      {repeat?.unit === 'week' && (
        <fieldset>
          <legend className="pds-label mb-2">On these days</legend>
          <div className="flex flex-wrap gap-1">
            {WEEKDAYS.map((day) => {
              const chosen = repeat.weekdays.includes(day)
              return (
                <button
                  key={day}
                  type="button"
                  className="pds-button pds-button-sm pds-button-toggle"
                  aria-pressed={chosen}
                  onClick={() =>
                    onChange({
                      ...repeat,
                      weekdays: WEEKDAYS.filter((other) =>
                        other === day ? !chosen : repeat.weekdays.includes(other),
                      ),
                    })
                  }
                >
                  {DAY_NAMES[day]}
                </button>
              )
            })}
          </div>
          <p className="pds-hint mt-2">Choose none to use the weekday it is due.</p>
        </fieldset>
      )}
    </div>
  )
}

function Subtasks({
  subtasks,
  onChange,
}: {
  subtasks: Subtask[]
  onChange: (subtasks: Subtask[]) => void
}) {
  const [text, setText] = useState('')
  const add = () => {
    if (!text.trim()) return
    onChange([...subtasks, { text: text.trim(), done: false }])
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
