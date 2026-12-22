import { ErrorMessage, useAction } from '../../app/action.js'
import { useDeck } from '../../app/deck.js'
import { checkIn, dailyGoal, describeStreak, type Habit } from './habits.js'

export function useCheckIn(habit: Habit) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const set = (date: string, count: number) =>
    void run(async () => {
      await checkIn(habit, date, count)
      await refresh()
    })
  return { busy, error, set }
}

/** Ticks a habit off for today, or counts up to its target. */
export function HabitToday({ habit, today }: { habit: Habit; today: string }) {
  const { busy, error, set } = useCheckIn(habit)
  const counted = dailyGoal(habit) > 1
  const status = [
    counted && `${habit.today} of ${habit.target}`,
    habit.every === 'week' && `${habit.progress} of ${habit.target} this week`,
    habit.streak > 0 && describeStreak(habit),
  ].filter(Boolean)

  return (
    <div className="grid gap-1">
      <div className="flex items-start gap-2">
        {!counted && (
          <input
            type="checkbox"
            className="deck-checkbox"
            aria-label={`Done today: ${habit.name}`}
            checked={habit.today > 0}
            disabled={busy}
            onChange={(event) => set(today, event.target.checked ? 1 : 0)}
          />
        )}
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="break-words">{habit.name}</p>
          <p className="pds-hint empty:hidden">{status.join(' · ')}</p>
        </div>
        {counted && (
          <div className="flex gap-1">
            <button
              type="button"
              className="pds-button pds-button-sm pds-button-outline"
              aria-label={`One fewer: ${habit.name}`}
              disabled={busy || habit.today === 0}
              onClick={() => set(today, habit.today - 1)}
            >
              −
            </button>
            <button
              type="button"
              className="pds-button pds-button-sm pds-button-outline"
              aria-label={`One more: ${habit.name}`}
              disabled={busy}
              onClick={() => set(today, habit.today + 1)}
            >
              +
            </button>
          </div>
        )}
      </div>
      <ErrorMessage error={error} />
    </div>
  )
}
