import { ErrorMessage, useAction } from '../../app/action.js'
import { useDeck } from '../../app/deck.js'
import {
  answerCheck,
  checkIn,
  dailyGoal,
  describeStreak,
  formatDate,
  type Habit,
} from './habits.js'

export function useCheckIn(habit: Habit) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const save = (send: () => Promise<unknown>) =>
    void run(async () => {
      await send()
      await refresh()
    })
  return {
    busy,
    error,
    set: (date: string, count: number) => save(() => checkIn(habit, date, count)),
    answer: (onTrack: boolean) => save(() => answerCheck(habit, onTrack)),
  }
}

/** Asks whether an established habit is still kept. */
function HabitCheck({ habit }: { habit: Habit }) {
  const { busy, error, answer } = useCheckIn(habit)
  return (
    <div className="grid gap-2" role="group" aria-label={habit.name}>
      <div className="grid gap-1">
        <p className="break-words">{habit.name}</p>
        <p className="pds-hint">Still on track?</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="pds-button pds-button-sm pds-button-outline"
          disabled={busy}
          onClick={() => answer(true)}
        >
          On track
        </button>
        <button
          type="button"
          className="pds-button pds-button-sm"
          disabled={busy}
          onClick={() => answer(false)}
        >
          {habit.every === 'week' ? 'Go back to weekly' : 'Go back to daily'}
        </button>
      </div>
      <ErrorMessage error={error} />
    </div>
  )
}

/** Ticks a habit off for today, counts up to its target, or checks an established one. */
export function HabitToday({ habit, today }: { habit: Habit; today: string }) {
  return habit.checkDue ? <HabitCheck habit={habit} /> : <HabitTick habit={habit} today={today} />
}

function HabitTick({ habit, today }: { habit: Habit; today: string }) {
  const { busy, error, set } = useCheckIn(habit)
  const counted = dailyGoal(habit) > 1
  const { established } = habit
  // Nothing to tick, except to take back a tick from today.
  const ticks = !established || habit.today > 0
  const status = [
    established && `Established · next check ${formatDate(established.nextCheck)}`,
    ticks && counted && `${habit.today} of ${habit.target}`,
    !established && habit.every === 'week' && `${habit.progress} of ${habit.target} this week`,
    !established && habit.streak > 0 && describeStreak(habit),
  ].filter(Boolean)

  return (
    <div className="grid gap-1">
      <div className="flex items-start gap-2">
        {ticks && !counted && (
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
        {ticks && counted && (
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
