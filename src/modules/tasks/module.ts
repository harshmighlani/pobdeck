import { z } from 'zod'
import { anyRecord, defineModule } from '../../worker/modules.js'
import {
  categoryAdd,
  categoryDelete,
  categoryUpdate,
  columnAdd,
  columnDelete,
  columnUpdate,
} from './board-commands.js'
import { tasksAdd, tasksDelete, tasksList, tasksOverview, tasksUpdate } from './commands.js'
import { categoryType, columnType, taskType } from './records.js'

// The form offers these as a choice, from what tasks_list returns.
const category = z
  .string()
  .max(100)
  .default('')
  .describe('A category id, or empty for all.')
  .meta({ title: 'Category', optionsFrom: { command: 'tasks_list', list: 'categories' } })
const column = z
  .string()
  .min(1)
  .max(100)
  .default('todo')
  .meta({ title: 'Column', optionsFrom: { command: 'tasks_list', list: 'columns' } })

export default defineModule({
  name: 'tasks',
  title: 'Tasks',
  recordTypes: [anyRecord(taskType), anyRecord(columnType), anyRecord(categoryType)],
  commands: [
    tasksList,
    tasksAdd,
    tasksUpdate,
    tasksDelete,
    columnAdd,
    columnUpdate,
    columnDelete,
    categoryAdd,
    categoryUpdate,
    categoryDelete,
  ],
  widgets: [
    {
      type: 'tasks_due',
      title: 'Tasks due',
      description:
        'Tasks due today or overdue, with tick boxes and a box to add one for today. Can look further ahead.',
      size: { w: 4, h: 6 },
      settings: z.strictObject({
        days: z.number().int().min(0).max(60).default(0).meta({ title: 'Days ahead to include' }),
        category,
      }),
      label: () => 'Tasks due',
    },
    {
      type: 'tasks_column',
      title: 'Task column',
      description: 'The tasks in one column of the board, with tick boxes and a box to add one.',
      size: { w: 4, h: 6 },
      settings: z.strictObject({ column, category }),
      label: () => 'Task column',
    },
    {
      type: 'tasks_count',
      title: 'Task count',
      description: 'How many tasks are open, overdue, due today or done today.',
      size: { w: 3, h: 3 },
      settings: z.strictObject({
        count: z
          .enum(['open', 'overdue', 'today', 'doneToday'])
          .default('open')
          .describe('today leaves out overdue tasks.')
          .meta({
            title: 'Count',
            labels: {
              open: 'Open',
              overdue: 'Overdue',
              today: 'Due today',
              doneToday: 'Done today',
            },
          }),
      }),
      label: ({ count }) => `Task count: ${count}`,
    },
  ],
  overview: ({ db, now }) => tasksOverview(db, now),
})
