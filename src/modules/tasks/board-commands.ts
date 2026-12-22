import { z } from 'zod'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { arrange } from '../../worker/commands/arrange.js'
import { defineWrite } from '../../worker/commands/define.js'
import { CommandError } from '../../worker/commands/errors.js'
import { findRecord, type StoredRecord } from '../../worker/commands/store.js'
import {
  categorySchema,
  categoryType,
  columnSchema,
  columnType,
  DONE,
  readColumns,
  toCategory,
  toColumn,
  type CategoryData,
} from './records.js'

// Adding, changing and deleting share one tool, because agents choose better from a short list.
const target = {
  action: z.enum(['add', 'update', 'delete']),
  id: z.string().min(1).max(100).optional().describe('From tasks_list. Not for add.'),
  version: z.number().int().min(1).optional().describe('The version last read. Not for add.'),
  name: z.string().trim().min(1).max(50).optional().describe('Needed for add.'),
}

function needName(name: string | undefined): string {
  if (name === undefined) throw new CommandError('invalid_input', 'Give the new one a name.')
  return name
}

function needTarget({ id, version }: { id?: string | undefined; version?: number | undefined }) {
  if (id === undefined || version === undefined) {
    throw new CommandError('invalid_input', 'Say which one, with its id and version.')
  }
  return { id, version }
}

const PAST = { add: 'Added', update: 'Changed', delete: 'Deleted' }

export const columnEdit = defineWrite({
  name: 'task_column_edit',
  title: 'Add, change or delete a task column',
  description:
    'Change the columns of the task board. A new one goes just before the done column. Deleting one moves it to the trash: its tasks show in the first column, and go back if it is restored. The done column, and the last other one, cannot be deleted.',
  input: z.object({
    ...target,
    position: z
      .number()
      .int()
      .min(0)
      .max(20)
      .optional()
      .describe('With update only: its new place, where 0 is the far left.'),
  }),
  output: z.object({ columns: z.array(columnSchema).describe('All of them, left to right.') }),
  destructive: true,
  async prepare({ action, name, position, ...rest }, { db }, draft) {
    const columns = await readColumns(db)
    const finish = (after: typeof columns) => ({
      summary: `${PAST[action]} a task column`,
      result: { columns: after.map(toColumn) },
    })
    if (action === 'add') {
      const data = { name: needName(name), order: 0 }
      await columnType.checkRestore!(db, data)
      const at = columns.findIndex(({ id }) => id === DONE)
      const done = columns[at]!.data.order
      const before = columns[at - 1]?.data.order ?? done - 2
      const added = draft.create(columnType, { ...data, order: (before + done) / 2 })
      return finish(columns.toSpliced(at, 0, added))
    }

    const { id, version } = needTarget(rest)
    const before = await findRecord(db, columnType, id)
    if (action === 'update') {
      draft.check(columnType, before, version)
      const after = arrange(draft, columnType, columns, id, name ? { name } : {}, position)
      if (draft.isEmpty) throw new CommandError('conflict', 'The column is already like that.')
      return finish(after)
    }
    if (id === DONE) throw new CommandError('conflict', 'The done column cannot be deleted.')
    draft.trash(columnType, before, version)
    if (columns.length <= 2) {
      throw new CommandError('conflict', 'Tasks need at least one column besides done.')
    }
    return finish(columns.filter((column) => column.id !== id))
  },
})

export const categoryEdit = defineWrite({
  name: 'task_category_edit',
  title: 'Add, change or delete a task category',
  description:
    'Change the categories that tasks can belong to, such as Home or Work. Deleting one moves it to the trash: its tasks stay, without a category, and get it back if it is restored.',
  input: z.object({ ...target, colour: z.enum(LABEL_COLOURS).optional() }),
  output: z.object({ category: categorySchema }),
  destructive: true,
  async prepare({ action, name, colour, ...rest }, { db }, draft) {
    const finish = (category: StoredRecord<CategoryData>) => ({
      summary: `${PAST[action]} a task category`,
      result: { category: toCategory(category) },
    })
    if (action === 'add') {
      const data = { name: needName(name), colour: colour ?? 'grey' }
      await categoryType.checkRestore!(db, data)
      return finish(draft.create(categoryType, data))
    }
    const { id, version } = needTarget(rest)
    const before = await findRecord(db, categoryType, id)
    if (action === 'delete') return finish(draft.trash(categoryType, before, version))
    const data = { name: name ?? before.data.name, colour: colour ?? before.data.colour }
    return finish(draft.update(categoryType, before, version, data))
  },
})
