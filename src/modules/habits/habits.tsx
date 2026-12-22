import { runCommand } from '../../app/api.js'
import { useCommand } from '../../app/deck.js'
import { DAY_NAMES } from '../../app/fields.js'
import type { LabelColour } from '../../shared/colours.js'
import { weekdayOf, type Weekday } from '../../shared/dates.js'

export interface HabitFields {
  name: string
  colour: LabelColour
  every: 'day' | 'week'
  weekdays: Weekday[]
  target: number
}
export interface Habit extends HabitFields {
  id: string
  version: number
  /** Null while it is followed each day or week. */
  established: { since: string; lastCheck: string; nextCheck: string } | null
  /** Time to say whether an established habit is on track. */
  checkDue: boolean
  dueToday: boolean
  /** Times done today. */
  today: number
  /** Times done this day or week. */
  progress: number
  done: boolean
  streak: number
  bestStreak: number
  checkIns: { date: string; count: number }[]
}

export const useHabits = (input: object = {}) =>
  useCommand<{ today: string; habits: Habit[] }>('habits_list', input)

export const checkIn = (habit: Habit, date: string, count: number) =>
  runCommand('habits_check_in', { checkIns: [{ habit: habit.id, date, count }] })

export const answerCheck = (habit: Habit, onTrack: boolean) =>
  runCommand('habits_check_in', { checkIns: [{ habit: habit.id, onTrack }] })

/** What one tick means: all of a daily habit, or one time for a weekly one. */
export const dailyGoal = ({ every, target }: HabitFields) => (every === 'week' ? 1 : target)

export const isScheduled = ({ every, weekdays }: HabitFields, date: string) =>
  every === 'week' || weekdays.length === 0 || weekdays.includes(weekdayOf(date))

/** 0 for not done, 1 for partly and 2 for done. */
export const levelOf = (habit: HabitFields, count: number) =>
  count === 0 ? 0 : count < dailyGoal(habit) ? 1 : 2

export const plural = (count: number, word: string) =>
  `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`

export function describeSchedule({ every, weekdays, target }: HabitFields): string {
  if (every === 'week') return `${target === 1 ? 'Once' : plural(target, 'time')} a week`
  const days = weekdays.length ? weekdays.map((day) => DAY_NAMES[day]).join(', ') : 'Every day'
  return target === 1 ? days : `${days}, ${plural(target, 'time')}`
}

export const describeStreak = ({ every, streak }: Habit) => `${plural(streak, every)} in a row`

export const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
