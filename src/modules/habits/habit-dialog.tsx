import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Dialog } from '../../app/dialog.js'
import { COLOUR_NAMES, Field, WeekdayPicker } from '../../app/fields.js'
import type { LabelColour } from '../../shared/colours.js'
import type { Habit, HabitFields } from './habits.js'

const NEW: HabitFields = { name: '', colour: 'green', every: 'day', weekdays: [], target: 1 }

export function HabitDialog({
  habit: opened,
  onClose,
}: {
  /** Left out to add one. */
  habit: (HabitFields & Pick<Habit, 'id' | 'version'> & { established: object | null }) | undefined
  onClose: () => void
}) {
  // The version being edited stays fixed, so a change made meanwhile is noticed when saving.
  const [habit] = useState(opened)
  const [form, setForm] = useState<HabitFields>(() => {
    const { name, colour, every, weekdays, target } = habit ?? NEW
    return { name, colour, every, weekdays, target }
  })
  const [established, setEstablished] = useState(Boolean(habit?.established))
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const set = (changed: Partial<HabitFields>) => setForm({ ...form, ...changed })

  const finish = (command: string, input: object, close: () => void) =>
    void run(async () => {
      await runCommand(command, input)
      await refresh()
      close()
    })
  function submit(event: FormEvent, close: () => void) {
    event.preventDefault()
    if (habit)
      finish('habits_update', { id: habit.id, version: habit.version, ...form, established }, close)
    else finish('habits_add', { ...form, established }, close)
  }

  return (
    <Dialog title={habit ? 'Edit habit' : 'Add a habit'} onClose={onClose}>
      {(close) => (
        <form onSubmit={(event) => submit(event, close)} className="grid gap-4">
          <Field label="Name">
            {(id) => (
              <input
                id={id}
                className="pds-input"
                required
                maxLength={100}
                value={form.name}
                onChange={(event) => set({ name: event.target.value })}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="How many times">
              {(id) => (
                <input
                  id={id}
                  type="number"
                  className="pds-input"
                  required
                  min={1}
                  max={100}
                  value={form.target || ''}
                  onChange={(event) => set({ target: Number(event.target.value) })}
                />
              )}
            </Field>
            <Field label="Every">
              {(id) => (
                <select
                  id={id}
                  className="pds-input"
                  value={form.every}
                  onChange={(event) => set({ every: event.target.value as HabitFields['every'] })}
                >
                  <option value="day">Day</option>
                  <option value="week">Week</option>
                </select>
              )}
            </Field>
          </div>
          {form.every === 'day' && (
            <fieldset>
              <legend className="pds-label mb-2">On these days</legend>
              <WeekdayPicker chosen={form.weekdays} onChange={(weekdays) => set({ weekdays })} />
              <p className="pds-hint mt-2">Choose none for every day.</p>
            </fieldset>
          )}
          <Field label="Colour">
            {(id) => (
              <select
                id={id}
                className="pds-input"
                value={form.colour}
                onChange={(event) => set({ colour: event.target.value as LabelColour })}
              >
                {Object.entries(COLOUR_NAMES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <div className="grid gap-2">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="deck-checkbox"
                checked={established}
                onChange={(event) => setEstablished(event.target.checked)}
              />
              Established
            </label>
            <p className="pds-hint">
              Checked every two weeks instead. This happens by itself after 30 days without breaking
              a streak.
            </p>
          </div>
          {habit && (
            <p className="pds-hint">
              Streaks follow the current schedule, so changing it can change past ones.
            </p>
          )}
          <ErrorMessage error={error} />
          <div className="flex gap-2">
            <button type="submit" className="pds-button pds-button-primary" disabled={busy}>
              {busy ? 'Saving…' : habit ? 'Save' : 'Add habit'}
            </button>
            {habit && (
              <button
                type="button"
                className="pds-button"
                disabled={busy}
                onClick={() =>
                  finish('habits_delete', { id: habit.id, version: habit.version }, close)
                }
              >
                Delete
              </button>
            )}
          </div>
        </form>
      )}
    </Dialog>
  )
}
