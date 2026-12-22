import type { ReactNode } from 'react'
import { ErrorMessage } from '../../app/action.js'
import type { Widget } from '../../app/api.js'
import type { ModuleUi } from '../../app/deck.js'
import { LoadRecord } from '../../app/record.js'
import { HabitDialog } from './habit-dialog.js'
import { HabitToday } from './habit-items.js'
import { useHabits, type Habit, type HabitFields } from './habits.js'
import { Heatmap } from './heatmap.js'
import { HabitsScreen } from './screen.js'

function TodayWidget({ widget }: { widget: Widget<{ hideDone: boolean }> }) {
  const { data, error } = useHabits({ days: 1 })
  if (!data) return <ErrorMessage error={error} />
  const due = data.habits.filter(({ dueToday }) => dueToday)
  const shown = widget.settings.hideDone ? due.filter(({ done }) => !done) : due
  return (
    <div className="grid gap-3">
      <ErrorMessage error={error} />
      {shown.length === 0 && (
        <p className="pds-hint">{due.length === 0 ? 'No habits for today.' : 'All done.'}</p>
      )}
      <ul className="grid gap-3">
        {shown.map((habit) => (
          <li key={habit.id}>
            <HabitToday habit={habit} today={data.today} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Loads the one habit a widget is about. */
function OneHabit({
  id,
  days,
  children,
}: {
  id: string
  days: number
  children: (habit: Habit, today: string) => ReactNode
}) {
  const { data, error } = useHabits({ habit: id, days })
  if (!data) return <ErrorMessage error={error} />
  const [habit] = data.habits
  return habit ? (
    children(habit, data.today)
  ) : (
    <p className="pds-hint">This habit is no longer on the deck.</p>
  )
}

function StreakWidget({ widget }: { widget: Widget<{ habit: string }> }) {
  return (
    <OneHabit id={widget.settings.habit} days={1}>
      {(habit) => (
        <a href="#/habits" className="deck-count">
          <span className="pds-metric">{habit.streak.toLocaleString()}</span>
          <span className="pds-hint">
            {habit.streak === 1 ? habit.every : `${habit.every}s`} in a row: {habit.name}
          </span>
        </a>
      )}
    </OneHabit>
  )
}

function HeatmapWidget({ widget }: { widget: Widget<{ habit: string; weeks: number }> }) {
  const { habit: id, weeks } = widget.settings
  return (
    <OneHabit id={id} days={weeks * 7}>
      {(habit, today) => (
        <div className="grid gap-2">
          <p className="break-words">{habit.name}</p>
          <Heatmap habit={habit} today={today} weeks={weeks} />
        </div>
      )}
    </OneHabit>
  )
}

function HabitResult({ id, onClose }: { id: string; onClose: () => void }) {
  return (
    <LoadRecord<HabitFields> type="habit" id={id} onClose={onClose}>
      {(habit) => <HabitDialog habit={habit} onClose={onClose} />}
    </LoadRecord>
  )
}

export default {
  widgets: {
    habits_today: TodayWidget,
    habit_streak: StreakWidget,
    habit_heatmap: HeatmapWidget,
  },
  screen: { name: 'habits', title: 'Habits', component: HabitsScreen },
  results: { habit: { label: 'Habit', dialog: HabitResult } },
} satisfies ModuleUi
