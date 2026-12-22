import { ArrowDown, ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { Empty } from '../../app/empty.js'
import { DAY_NAMES } from '../../app/fields.js'
import { addDays, weekdayOf } from '../../shared/dates.js'
import { HabitDialog } from './habit-dialog.js'
import { HabitToday, useCheckIn } from './habit-items.js'
import {
  dailyGoal,
  describeSchedule,
  formatDate,
  isScheduled,
  levelOf,
  plural,
  useHabits,
  type Habit,
} from './habits.js'
import { Heatmap } from './heatmap.js'

const WEEKS = 53
const RECENT_DAYS = 7

export function HabitsScreen() {
  const { data, error } = useHabits({ days: WEEKS * 7 })
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)
  if (!data) return <ErrorMessage error={error} />

  const following = data.habits.filter((habit) => !habit.established)
  const established = data.habits.filter((habit) => habit.established)
  const list = (habits: Habit[], heading: 'h2' | 'h3') => (
    <ul className="grid gap-4 empty:hidden">
      {habits.map((habit, index) => (
        <HabitCard
          key={habit.id}
          habit={habit}
          heading={heading}
          today={data.today}
          above={habits[index - 1] && data.habits.indexOf(habits[index - 1]!)}
          below={habits[index + 1] && data.habits.indexOf(habits[index + 1]!)}
          edit={() => setEditing(habit)}
        />
      ))}
    </ul>
  )

  return (
    <>
      <ErrorMessage error={error} />
      <button
        type="button"
        className="pds-button pds-button-primary justify-self-start"
        onClick={() => setEditing('new')}
      >
        Add habit
      </button>
      {data.habits.length === 0 && (
        <Empty title="No habits yet">Add one here, or ask an agent to.</Empty>
      )}
      {list(following, 'h2')}
      {established.length > 0 && (
        <section className="grid gap-4" aria-labelledby="habits-established">
          <div className="grid gap-1">
            <h2 id="habits-established" className="pds-card-title">
              Established
            </h2>
            <p className="pds-hint">Each is checked every two weeks.</p>
          </div>
          {list(established, 'h3')}
        </section>
      )}
      {editing && (
        <HabitDialog
          habit={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

function HabitCard({
  habit,
  heading,
  today,
  above,
  below,
  edit,
}: {
  habit: Habit
  heading: 'h2' | 'h3'
  today: string
  /** The places in the whole list of the habits either side, if there are any. */
  above: number | undefined
  below: number | undefined
  edit: () => void
}) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const move = (position: number) =>
    void run(async () => {
      await runCommand('habits_update', { id: habit.id, version: habit.version, position })
      await refresh()
    })

  return (
    <li className="pds-card pds-card-lg grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <HabitToday habit={habit} today={today} heading={heading} />
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            className="pds-button pds-button-sm pds-icon-button"
            aria-label={`Move ${habit.name} up`}
            disabled={busy || above === undefined}
            onClick={() => move(above!)}
          >
            <ArrowUp aria-hidden="true" />
          </button>
          <button
            type="button"
            className="pds-button pds-button-sm pds-icon-button"
            aria-label={`Move ${habit.name} down`}
            disabled={busy || below === undefined}
            onClick={() => move(below!)}
          >
            <ArrowDown aria-hidden="true" />
          </button>
          <button
            type="button"
            className="pds-button pds-button-sm pds-button-outline"
            aria-label={`Edit ${habit.name}`}
            onClick={edit}
          >
            Edit
          </button>
        </div>
      </div>
      <ErrorMessage error={error} />
      <p className="pds-hint">
        {describeSchedule(habit)}
        {habit.established && ` · Established ${formatDate(habit.established.since)}`} · Best in the
        last year: {plural(habit.bestStreak, habit.every)}
      </p>
      <RecentDays habit={habit} today={today} />
      <Heatmap habit={habit} today={today} weeks={WEEKS} />
    </li>
  )
}

/** Fills in or clears a day that was missed. */
function RecentDays({ habit, today }: { habit: Habit; today: string }) {
  const { busy, error, set } = useCheckIn(habit)
  const counts = new Map(habit.checkIns.map(({ date, count }) => [date, count]))
  const days = Array.from({ length: RECENT_DAYS }, (_, day) =>
    addDays(today, day + 1 - RECENT_DAYS),
  )
  return (
    <>
      <div
        className="deck-days"
        data-colour={habit.colour}
        role="group"
        aria-label={`${habit.name}, last ${RECENT_DAYS} days`}
      >
        {days.map((date) => {
          const count = counts.get(date) ?? 0
          const level = levelOf(habit, count)
          return (
            <button
              key={date}
              type="button"
              className="deck-day"
              aria-label={date === today ? `Today, ${formatDate(date)}` : formatDate(date)}
              aria-pressed={level === 2 ? true : level === 1 ? 'mixed' : false}
              disabled={busy}
              onClick={() => set(date, level === 2 ? 0 : dailyGoal(habit))}
            >
              {date === today ? 'Today' : DAY_NAMES[weekdayOf(date)]}
              <span
                className="deck-day-mark"
                data-level={level}
                data-off={(level === 0 && !isScheduled(habit, date)) || undefined}
                aria-hidden="true"
              >
                {level === 2 ? '✓' : level === 1 ? count : ''}
              </span>
            </button>
          )
        })}
      </div>
      <ErrorMessage error={error} />
    </>
  )
}
