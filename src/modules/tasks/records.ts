import { DONE, MAX_OPEN } from './limits.js'
import { z } from 'zod'
import { LABEL_COLOURS } from '../../shared/colours.js'
import { WEEKDAYS } from '../../shared/dates.js'
import {
  checkOthers,
  checkRoom,
  listRecords,
  recordFields,
  type RecordType,
  type StoredRecord,
} from '../../worker/commands/store.js'

/** The column that means complete. It can be renamed and moved, but not deleted. */
const MAX_COLUMNS = 12
const MAX_CATEGORIES = 50

export const COLUMN_ROOM = {
  max: MAX_COLUMNS,
  message: `Tasks can have up to ${MAX_COLUMNS} columns.`,
}
export const CATEGORY_ROOM = {
  max: MAX_CATEGORIES,
  message: `Tasks can have up to ${MAX_CATEGORIES} categories.`,
}

export const PRIORITIES = ['none', 'low', 'medium', 'high'] as const

const repeat = z.object({
  every: z.number().int(),
  unit: z.enum(['day', 'week', 'month', 'year']),
  weekdays: z.array(z.enum(WEEKDAYS)),
  from: z.string(),
})

const taskData = z.object({
  title: z.string(),
  notes: z.string(),
  column: z.string(),
  category: z.string().nullable(),
  due: z.string().nullable(),
  priority: z.enum(PRIORITIES),
  subtasks: z.array(z.object({ text: z.string(), done: z.boolean() })),
  repeat: repeat.nullable(),
  order: z.number(),
  completedAt: z.string().nullable(),
  /** The owner's date when it was completed. */
  completedOn: z.string().nullable(),
  /** The task that completing this one created, so that reopening it can take that back. */
  repeated: z.object({ task: z.string(), repeat }).nullable(),
})
export type TaskData = z.infer<typeof taskData>
export type StoredTask = StoredRecord<TaskData>

export const taskType: RecordType<TaskData> = {
  name: 'task',
  table: 'tasks',
  schema: taskData,
  title: ({ title }) => title,
  notSearched: ['$.column', '$.category', '$.priority', '$.completed', '$.repeat'],
  checkRestore: (db, back) =>
    checkRoom(db, taskType, {
      adding: back.filter(({ data }) => data.column !== DONE).length,
      max: MAX_OPEN,
      message: `A deck holds up to ${MAX_OPEN} open tasks.`,
      where: `data ->> 'column' <> '${DONE}'`,
    }),
}

const columnData = z.object({ name: z.string(), order: z.number() })
export type ColumnData = z.infer<typeof columnData>
export const columnType: RecordType<ColumnData> = {
  name: 'task column',
  table: 'task_columns',
  schema: columnData,
  title: ({ name }) => name,
  // Search is for tasks. Without this, looking for “one” finds the Done column.
  notSearched: ['$'],
  checkRestore: (db, back) => checkRoom(db, columnType, { ...COLUMN_ROOM, adding: back.length }),
  checkTrash: (db, ids) =>
    checkOthers(db, columnType, ids, {
      where: `id <> '${DONE}'`,
      message: 'Tasks need at least one column besides done.',
    }),
}

const categoryData = z.object({ name: z.string(), colour: z.enum(LABEL_COLOURS) })
export type CategoryData = z.infer<typeof categoryData>
export const categoryType: RecordType<CategoryData> = {
  name: 'task category',
  table: 'task_categories',
  schema: categoryData,
  title: ({ name }) => name,
  notSearched: ['$'],
  checkRestore: (db, back) =>
    checkRoom(db, categoryType, { ...CATEGORY_ROOM, adding: back.length }),
}

/** Left to right. */
export const readColumns = async (db: D1Database) =>
  (await listRecords(db, columnType, 'live', MAX_COLUMNS))
    .reverse()
    .sort((a, b) => a.data.order - b.data.order)

const readCategories = async (db: D1Database) =>
  (await listRecords(db, categoryType, 'live', MAX_CATEGORIES)).sort((a, b) =>
    a.data.name.localeCompare(b.data.name),
  )

export const readOpenTasks = async (db: D1Database) =>
  (
    await listRecords(db, taskType, 'live', MAX_OPEN, {
      where: `data ->> 'column' <> '${DONE}'`,
      orderBy: 'seq',
    })
  ).sort((a, b) => a.data.order - b.data.order)

/** Most recently completed first. */
export const readDoneTasks = (db: D1Database, limit: number) =>
  listRecords(db, taskType, 'live', limit, {
    where: `data ->> 'column' = '${DONE}'`,
    orderBy: `data ->> 'completedAt' DESC`,
  })

export async function countDoneOn(db: D1Database, date: string): Promise<number> {
  const total = await db
    .prepare(
      `SELECT COUNT(*) AS total FROM tasks
       WHERE deleted_at IS NULL AND data ->> 'column' = ?1 AND data ->> 'completedOn' = ?2`,
    )
    .bind(DONE, date)
    .first<number>('total')
  return total ?? 0
}

export interface Board {
  columns: StoredRecord<ColumnData>[]
  categories: StoredRecord<CategoryData>[]
}

export async function readBoard(db: D1Database): Promise<Board> {
  const [columns, categories] = await Promise.all([readColumns(db), readCategories(db)])
  return { columns, categories }
}

export const firstColumn = ({ columns }: Board) =>
  columns.find(({ id }) => id !== DONE)?.id ?? 'todo'

/**
 * Where a task is shown. Deleting a column or category leaves its tasks as they are, so that
 * restoring it puts them back. Meanwhile they show in the first column, or with no category.
 */
export const columnOf = (board: Board, { column }: TaskData) =>
  board.columns.some(({ id }) => id === column) ? column : firstColumn(board)
const categoryOf = (board: Board, { category }: TaskData) =>
  board.categories.some(({ id }) => id === category) ? category : null

export const taskSchema = taskData
  .omit({ order: true, repeated: true })
  .extend({ ...recordFields, done: z.boolean() })
export const columnSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  name: z.string(),
  done: z.boolean().describe('True for the column that means complete.'),
})
export const categorySchema = categoryData.extend({ id: z.string(), version: z.number().int() })

export const toTask = (board: Board, { data, ...record }: StoredTask) =>
  taskSchema.parse({
    ...record,
    ...data,
    column: columnOf(board, data),
    category: categoryOf(board, data),
    done: data.column === DONE,
  })
export const toColumn = ({ id, version, data }: StoredRecord<ColumnData>) => ({
  id,
  version,
  name: data.name,
  done: id === DONE,
})
export const toCategory = ({ id, version, data }: StoredRecord<CategoryData>) => ({
  id,
  version,
  ...data,
})
