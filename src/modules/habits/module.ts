import { z } from 'zod'
import { readToday } from '../../worker/commands/settings.js'
import { anyRecord, defineModule } from '../../worker/modules.js'
import {
  habitsAdd,
  habitsCheckIn,
  habitsDelete,
  habitsList,
  habitsUpdate,
  measure,
} from './commands.js'
import { checkInType, habitType, readHabits, readHistory } from './records.js'

const habit = z
  .string()
  .min(1)
  .max(100)
  .describe('A habit id from habits_list.')
  .meta({ title: 'Habit', optionsFrom: { command: 'habits_list', list: 'habits' } })

export default defineModule({
  name: 'habits',
  title: 'Habits',
  recordTypes: [anyRecord(habitType), anyRecord(checkInType)],
  commands: [habitsList, habitsAdd, habitsUpdate, habitsDelete, habitsCheckIn],
  widgets: [
    {
      type: 'habits_today',
      title: 'Today’s habits',
      description:
        'The habits for today, to tick off, with their streaks. An established habit is there only when it is time to check it.',
      size: { w: 4, h: 6 },
      settings: z.strictObject({
        hideDone: z.boolean().default(false).meta({ title: 'Hide habits once they are done' }),
      }),
      label: () => 'Today’s habits',
    },
    {
      type: 'habit_streak',
      title: 'Habit streak',
      description: 'How many days or weeks in a row one habit has been done.',
      size: { w: 3, h: 3 },
      settings: z.strictObject({ habit }),
      label: () => 'Habit streak',
    },
    {
      type: 'habit_heatmap',
      title: 'Habit heatmap',
      description: 'A grid of the days one habit was done, for up to the last year.',
      size: { w: 6, h: 4 },
      settings: z.strictObject({
        habit,
        weeks: z.number().int().min(4).max(53).default(26).meta({ title: 'Weeks to show' }),
      }),
      label: () => 'Habit heatmap',
    },
  ],
  async overview({ db, now }) {
    const [habits, today] = await Promise.all([readHabits(db), readToday(db, now)])
    const measured = (await readHistory(db, habits, today)).map((entry) => measure(entry, today))
    return {
      today,
      dueToday: measured
        .filter(({ dueToday }) => dueToday)
        .map(({ id, name, every, target, progress, done, streak, established, checkDue }) => {
          return { id, name, every, target, progress, done, streak, established, checkDue }
        }),
    }
  },
})
