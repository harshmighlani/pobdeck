import { z } from 'zod'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { addDays, startOfWeek, WEEKDAYS } from '../../shared/dates.js'
import { CommandError } from '../../worker/commands/errors.js'
import {
  checkRoom,
  findRecord,
  findRecords,
  listRecords,
  type RecordType,
  type StoredRecord,
} from '../../worker/commands/store.js'
import { daysKept, streaks, type Counts } from './streaks.js'

const MAX_HABITS = 50
/** Enough for a year of whole weeks. */
export const MAX_DAYS = 371
/** Days without breaking a streak that make a habit established. */
export const DAYS_TO_ESTABLISH = 30
/** Days between checks that an established habit is on track. */
export const DAYS_BETWEEN_CHECKS = 14

const habitData = z.object({
  name: z.string(),
  colour: z.enum(LABEL_COLOURS),
  every: z.enum(['day', 'week']),
  weekdays: z.array(z.enum(WEEKDAYS)),
  target: z.number().int(),
  order: z.number(),
  /** Null while it is followed each day or week. */
  established: z
    .object({
      since: z.string(),
      /** When it was last said to be on track. */
      checked: z.string(),
      /** Whether a check-in did this, so that clearing the check-in can take it back. */
      byStreak: z.boolean(),
    })
    .nullable()
    .default(null),
  /** When it last stopped being established. The days that count towards it start again here. */
  followedFrom: z.string().nullable().default(null),
})
export type HabitData = z.infer<typeof habitData>
export type StoredHabit = StoredRecord<HabitData>

export const HABIT_ROOM = {
  max: MAX_HABITS,
  message: `A deck holds up to ${MAX_HABITS} habits.`,
}

export const habitType: RecordType<HabitData> = {
  name: 'habit',
  table: 'habits',
  schema: habitData,
  title: ({ name }) => name,
  notSearched: ['$.colour', '$.every', '$.weekdays', '$.established', '$.followedFrom'],
  checkRestore: (db, back) => checkRoom(db, habitType, { ...HABIT_ROOM, adding: back.length }),
}

const checkInData = z.object({
  habit: z.string(),
  /** The habit's name at the time, so the activity log can say what this was. */
  name: z.string(),
  date: z.string(),
  /** Clearing a check-in sets this to 0, which keeps the trash for things worth restoring. */
  count: z.number().int(),
})
export type CheckInData = z.infer<typeof checkInData>

export const checkInType: RecordType<CheckInData> = {
  name: 'check-in',
  table: 'habit_check_ins',
  schema: checkInData,
  title: ({ name, date, count }) => `${name}, ${date}: ${count}`,
  notSearched: ['$'],
  belongsTo: { type: 'habit', id: `data ->> 'habit'`, of: ({ habit }) => habit },
  async checkRestore(db, back) {
    const habits = [...new Set(back.map(({ data }) => data.habit))]
    if ((await findRecords(db, habitType, habits)).some(({ deletedAt }) => deletedAt !== null)) {
      throw new CommandError('conflict', 'Its habit is in the trash. Restore that first.')
    }
  },
}

/** One record for each habit and day, so checking in twice cannot make two. */
export const checkInId = (habit: string, date: string) => `${habit}:${date}`

export const readHabits = async (db: D1Database) =>
  (await listRecords(db, habitType, 'live', MAX_HABITS))
    .reverse()
    .sort((a, b) => a.data.order - b.data.order)

async function readCounts(
  db: D1Database,
  habits: string[],
  from: string,
  pending: CheckInData[],
): Promise<Map<string, Counts>> {
  const { results } = await db
    .prepare(
      `SELECT data ->> 'habit' AS habit, data ->> 'date' AS date, data ->> 'count' AS count
       FROM habit_check_ins
       WHERE deleted_at IS NULL AND data ->> 'habit' IN (SELECT value FROM json_each(?1))
         AND data ->> 'date' >= ?2`,
    )
    .bind(JSON.stringify(habits), from)
    .all<{ habit: string; date: string; count: number }>()
  // Later entries replace earlier ones for the same day.
  const byHabit = Map.groupBy([...results, ...pending], ({ habit }) => habit)
  return new Map(
    habits.map((id) => [id, new Map(byHabit.get(id)?.map(({ date, count }) => [date, count]))]),
  )
}

export interface HabitHistory {
  habit: StoredHabit
  counts: Counts
  streak: number
  bestStreak: number
  /** Whether the streak has lasted long enough to make it established. */
  isKept: boolean
}

/**
 * Each habit with its last year. Older check-ins are read only for a streak that long. `pending`
 * counts check-ins that are about to be saved.
 */
export async function readHistory(
  db: D1Database,
  habits: StoredHabit[],
  today: string,
  pending: CheckInData[] = [],
): Promise<HabitHistory[]> {
  const from = startOfWeek(addDays(today, 1 - MAX_DAYS))
  const recent = await readCounts(
    db,
    habits.map(({ id }) => id),
    from,
    pending,
  )
  const measured = habits.map((habit) => {
    const counts = recent.get(habit.id)!
    const kept = daysKept(habit.data, counts, today, from, habit.data.followedFrom)
    const isKept = kept >= DAYS_TO_ESTABLISH
    return { habit, counts, isKept, ...streaks(habit.data, counts, today, from) }
  })
  const long = measured.filter(({ reachesStart }) => reachesStart).map(({ habit }) => habit.id)
  const older =
    long.length > 0 ? await readCounts(db, long, '', pending) : new Map<string, Counts>()
  return measured.map(({ habit, counts, isKept, current, best }) => {
    const all = older.get(habit.id)
    if (!all?.size) return { habit, counts, isKept, streak: current, bestStreak: best }
    const first = startOfWeek([...all.keys()].sort()[0]!)
    const streak = streaks(habit.data, all, today, first).current
    return { habit, counts, isKept, streak, bestStreak: Math.max(best, streak) }
  })
}
