import { z } from 'zod'
import { defineWrite } from '../../worker/commands/define.js'
import { CommandError } from '../../worker/commands/errors.js'
import { findRecord } from '../../worker/commands/store.js'
import {
  CATEGORY_COLOURS,
  categorySchema,
  categoryType,
  columnSchema,
  columnType,
  DONE,
  readColumns,
  toCategory,
  toColumn,
} from './records.js'

const name = z.string().trim().min(1).max(50)
const colour = z.enum(CATEGORY_COLOURS)
const target = {
  id: z.string().min(1).max(100).describe('Its id, from tasks_list.'),
  version: z.number().int().min(1).describe('The version you last read.'),
}

export const columnAdd = defineWrite({
  name: 'task_column_add',
  title: 'Add a task column',
  description: 'Add a column to the task board. It goes just before the done column.',
  input: z.object({ name }),
  output: z.object({ column: columnSchema }),
  destructive: false,
  async prepare({ name }, { db }, draft) {
    await columnType.checkRestore!(db, { name, order: 0 })
    const columns = await readColumns(db)
    const at = columns.findIndex(({ id }) => id === DONE)
    const done = columns[at]!.data.order
    const before = columns[at - 1]?.data.order ?? done - 2
    const column = draft.create(columnType, { name, order: (before + done) / 2 })
    return { summary: 'Added a task column', result: { column: toColumn(column) } }
  },
})

export const columnUpdate = defineWrite({
  name: 'task_column_update',
  title: 'Rename or move a task column',
  description:
    'Change a column’s name or its place on the board. Pass its version from tasks_list.',
  input: z.object({
    ...target,
    name: name.optional(),
    position: z.number().int().min(0).max(20).optional().describe('0 is the far left.'),
  }),
  output: z.object({ columns: z.array(columnSchema) }),
  destructive: true,
  async prepare({ id, version, name, position }, { db }, draft) {
    const before = await findRecord(db, columnType, id)
    draft.check(columnType, before, version)
    const columns = await readColumns(db)
    const others = columns.filter((column) => column.id !== id)
    const at = position ?? columns.findIndex((column) => column.id === id)
    const arranged = others.toSpliced(at, 0, before).map((column, index) => {
      const data = {
        name: column.id === id ? (name ?? column.data.name) : column.data.name,
        order: position === undefined ? column.data.order : index,
      }
      return data.name === column.data.name && data.order === column.data.order
        ? column
        : draft.set(columnType, column, { data, deletedAt: null })
    })
    if (draft.isEmpty) throw new CommandError('conflict', 'The column is already like that.')
    return { summary: 'Changed a task column', result: { columns: arranged.map(toColumn) } }
  },
})

export const columnDelete = defineWrite({
  name: 'task_column_delete',
  title: 'Delete a task column',
  description:
    'Move a column to the trash. Its tasks show in the first column, and go back if it is restored. The done column, and the last other one, cannot be deleted.',
  input: z.object(target),
  output: z.object({ id: z.string() }),
  destructive: true,
  async prepare({ id, version }, { db }, draft) {
    if (id === DONE) throw new CommandError('conflict', 'The done column cannot be deleted.')
    const before = await findRecord(db, columnType, id)
    draft.trash(columnType, before, version)
    if ((await readColumns(db)).length <= 2) {
      throw new CommandError('conflict', 'Tasks need at least one column besides done.')
    }
    return { summary: 'Deleted a task column', result: { id } }
  },
})

const categoryOutput = z.object({ category: categorySchema })

export const categoryAdd = defineWrite({
  name: 'task_category_add',
  title: 'Add a task category',
  description: 'Add a category that tasks can belong to, such as Home or Work.',
  input: z.object({ name, colour: colour.default('grey') }),
  output: categoryOutput,
  destructive: false,
  async prepare(data, { db }, draft) {
    await categoryType.checkRestore!(db, data)
    const category = toCategory(draft.create(categoryType, data))
    return { summary: 'Added a task category', result: { category } }
  },
})

export const categoryUpdate = defineWrite({
  name: 'task_category_update',
  title: 'Edit a task category',
  description: 'Change a category’s name or colour. Pass its version from tasks_list.',
  input: z.object({ ...target, name: name.optional(), colour: colour.optional() }),
  output: categoryOutput,
  destructive: true,
  async prepare({ id, version, name, colour }, { db }, draft) {
    const before = await findRecord(db, categoryType, id)
    const data = { name: name ?? before.data.name, colour: colour ?? before.data.colour }
    const category = toCategory(draft.update(categoryType, before, version, data))
    return { summary: 'Changed a task category', result: { category } }
  },
})

export const categoryDelete = defineWrite({
  name: 'task_category_delete',
  title: 'Delete a task category',
  description:
    'Move a category to the trash. Its tasks stay, without a category, and get it back if it is restored.',
  input: z.object(target),
  output: z.object({ id: z.string() }),
  destructive: true,
  async prepare({ id, version }, { db }, draft) {
    draft.trash(categoryType, await findRecord(db, categoryType, id), version)
    return { summary: 'Deleted a task category', result: { id } }
  },
})
