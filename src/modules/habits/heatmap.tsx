import { addDays, daysBetween, startOfWeek } from '../../shared/dates.js'
import { formatDate, isScheduled, levelOf, plural, type Habit } from './habits.js'

const CELL = 12
const STEP = 15

/** The days a habit was done, as a grid of weeks. The text below it says the same in numbers. */
export function Heatmap({ habit, today, weeks }: { habit: Habit; today: string; weeks: number }) {
  const from = addDays(startOfWeek(today), -7 * (weeks - 1))
  const counts = new Map(habit.checkIns.map(({ date, count }) => [date, count]))
  const days = Array.from({ length: daysBetween(from, today) + 1 }, (_, day) => addDays(from, day))
  const done = days.filter((date) => levelOf(habit, counts.get(date) ?? 0) === 2).length
  const summary = `Done on ${plural(done, 'day')} in the last ${plural(weeks, 'week')}.`

  return (
    <div className="grid gap-2" data-colour={habit.colour}>
      <div className="deck-heatmap-scroll" tabIndex={0} role="img" aria-label={summary}>
        <svg
          className="deck-heatmap"
          width={weeks * STEP}
          height={7 * STEP}
          viewBox={`-1 -1 ${weeks * STEP} ${7 * STEP}`}
        >
          {days.map((date, index) => {
            const count = counts.get(date) ?? 0
            return (
              <rect
                key={date}
                x={Math.floor(index / 7) * STEP}
                y={(index % 7) * STEP}
                width={CELL}
                height={CELL}
                rx={3}
                data-level={levelOf(habit, count)}
                data-off={!isScheduled(habit, date) || undefined}
              >
                <title>
                  {formatDate(date)}: {count === 0 ? 'not done' : plural(count, 'time')}
                </title>
              </rect>
            )
          })}
        </svg>
      </div>
      <p className="pds-hint">{summary}</p>
    </div>
  )
}
