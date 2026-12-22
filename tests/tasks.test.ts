import { describe, expect, it } from 'vitest'
import { addDays } from '../src/shared/dates.js'
import { countSaved, ok, refused } from './helpers.js'

interface Task {
  id: string
  version: number
  title: string
  column: string
  category: string | null
  due: string | null
  done: boolean
  completedOn: string | null
  subtasks: { text: string; done: boolean }[]
  repeat: { every: number; unit: string; from: string } | null
}
interface Named {
  id: string
  version: number
  name: string
}
interface List {
  today: string
  counts: { open: number; overdue: number; today: number; doneToday: number }
  columns: Named[]
  categories: Named[]
  total: number
  tasks: Task[]
}
interface Updated {
  tasks: Task[]
  created: Task[]
  activityId: string
}

const list = (input: object = {}) => ok<List>('tasks_list', input)
const add = async (...tasks: object[]) =>
  (await ok<{ tasks: Task[] }>('tasks_add', { tasks })).tasks
const change = ({ id, version }: Task, values: object) =>
  ok<Updated>('tasks_update', { tasks: [{ id, version, ...values }] })
const titles = async (input: object = {}) => (await list(input)).tasks.map(({ title }) => title)

describe('tasks', () => {
  it('start in the first column, in the order they were added', async () => {
    const [first] = await add(
      { title: 'One' },
      { title: 'Two', column: 'doing' },
      { title: 'Three' },
    )
    expect(first).toMatchObject({ column: 'todo', due: null, done: false, version: 1 })
    expect(await titles({ column: 'todo' })).toEqual(['One', 'Three'])
    const { counts, columns } = await list()
    expect(counts).toEqual({ open: 3, overdue: 0, today: 0, doneToday: 0 })
    expect(columns.map(({ name }) => name)).toEqual(['To do', 'Doing', 'Done'])
  })

  it('are added as one change', async () => {
    const { activityId } = await ok<{ activityId: string }>('tasks_add', {
      tasks: Array.from({ length: 50 }, (_, index) => ({ title: `Task ${index}` })),
    })
    expect((await list()).total).toBe(50)
    await ok('undo', { activityId })
    expect((await list()).total).toBe(0)
  })

  it('are listed by due date, with counts', async () => {
    const { today } = await list()
    await add(
      { title: 'Later', due: addDays(today, 5) },
      { title: 'Today', due: today },
      { title: 'Late', due: addDays(today, -1) },
      { title: 'Whenever' },
    )
    expect(await titles({ dueBy: today })).toEqual(['Late', 'Today'])
    expect((await list()).counts).toMatchObject({ open: 4, overdue: 1, today: 1 })
    const overview = await ok<{ modules: { tasks: { dueWithinAWeek: Task[] } } }>(
      'deck_overview',
      {},
    )
    expect(JSON.stringify(overview)).toContain('"dueWithinAWeek":[{')
  })

  it('refuse what does not exist or has changed', async () => {
    const [task] = await add({ title: 'One' })
    await change(task!, { title: 'Two' })
    const edit = (values: object) => ({ tasks: [{ id: task!.id, version: 2, ...values }] })
    await refused('tasks_update', edit({ version: 1, title: 'x' }), 409, /version 2/)
    await refused('tasks_update', edit({ column: 'nope' }), 404, /no column/)
    await refused('tasks_update', edit({ category: 'nope' }), 404, /no category/)
    await refused('tasks_update', edit({ due: '2026-02-30' }), 400, /date/)
    await refused('tasks_update', edit({ done: true, column: 'doing' }), 400, /done column/)
    await refused('tasks_update', { tasks: [{ id: 'nope', version: 1 }] }, 404, /no task/)
    await refused('tasks_add', { tasks: [{ title: 'x', column: 'nope' }] }, 404, /no column/)
    await refused('tasks_add', { tasks: [{ title: ' ' }] }, 400, /./)
  })

  it('move within and between columns', async () => {
    const [one, two, three] = await add({ title: 'One' }, { title: 'Two' }, { title: 'Three' })
    await change(three!, { before: one!.id })
    expect(await titles()).toEqual(['Three', 'One', 'Two'])
    await change(two!, { before: one!.id })
    expect(await titles()).toEqual(['Three', 'Two', 'One'])
    const moved = await change(one!, { column: 'doing' })
    expect(await titles({ column: 'doing' })).toEqual(['One'])
    await ok('undo', { activityId: moved.activityId })
    expect(await titles()).toEqual(['Three', 'Two', 'One'])
    await change({ ...one!, version: 3 }, { column: 'doing' })
    await refused(
      'tasks_update',
      { tasks: [{ id: three!.id, version: 2, before: one!.id }] },
      409,
      /not in that column/,
    )
  })

  it('still have room between them after many moves', async () => {
    const [first, a, b] = await add({ title: 'First' }, { title: 'A' }, { title: 'B' })
    const latest = async (id: string) => (await list()).tasks.find((task) => task.id === id)!
    // Each move halves the gap below the first task, so this runs out of numbers without spacing.
    for (let turn = 0; turn < 60; turn++) {
      const [mover, other] = turn % 2 ? [a!, b!] : [b!, a!]
      await change(await latest(mover.id), { before: other.id })
    }
    expect(await titles()).toEqual(['First', 'A', 'B'])
    expect((await latest(first!.id)).version).toBeGreaterThan(0)
  })

  it('go to the trash together and are found by search', async () => {
    const tasks = await add({ title: 'Buy milk', priority: 'high' }, { title: 'Oat milk' })
    const find = async (query: string) =>
      (await ok<{ results: unknown[] }>('search', { query })).results.length
    expect([await find('milk'), await find('high'), await find('todo')]).toEqual([2, 0, 0])
    const removed = await ok<{ activityId: string }>('tasks_delete', { tasks })
    expect((await list()).total).toBe(0)
    await ok('undo', { activityId: removed.activityId })
    expect((await list()).total).toBe(2)
  })
})

describe('completing', () => {
  it('records the day, and reopening clears it', async () => {
    const [task] = await add({ title: 'One' })
    const done = (await change(task!, { done: true })).tasks[0]!
    const { today, counts, total } = await list()
    expect(done).toMatchObject({ done: true, column: 'done', completedOn: today })
    expect([total, counts.doneToday]).toEqual([0, 1])
    expect(await titles({ status: 'done' })).toEqual(['One'])
    const open = (await change(done, { done: false })).tasks[0]!
    expect(open).toMatchObject({ done: false, column: 'todo', completedOn: null })
  })

  it('works by moving to the done column too', async () => {
    const [task] = await add({ title: 'One', column: 'doing' })
    const [done] = (await change(task!, { column: 'done' })).tasks
    expect(done).toMatchObject({ done: true })
    expect((await change(done!, { column: 'doing' })).tasks[0]).toMatchObject({
      done: false,
      column: 'doing',
    })
  })

  it('creates the next of a repeating task, with its steps unticked', async () => {
    const { today } = await list()
    const [task] = await add({
      title: 'Bins',
      due: addDays(today, -10),
      column: 'doing',
      repeat: { unit: 'week' },
      subtasks: [{ text: 'Recycling', done: true }],
    })
    const { tasks, created } = await change(task!, { done: true })
    expect(tasks[0]!.repeat).toBeNull()
    expect(created).toHaveLength(1)
    expect(created[0]).toMatchObject({
      column: 'todo',
      due: addDays(today, 4),
      subtasks: [{ text: 'Recycling', done: false }],
      repeat: { every: 1, unit: 'week', from: addDays(today, -10) },
    })
  })

  it('takes the next one back when undone or reopened, unless it was changed', async () => {
    const { today } = await list()
    const task = async () =>
      (await add({ title: 'Daily', due: today, repeat: { unit: 'day' } }))[0]!
    const undone = await change(await task(), { done: true })
    await ok('undo', { activityId: undone.activityId })
    expect((await list()).total).toBe(1)

    const reopened = await change((await list()).tasks[0]!, { done: true })
    const [open] = (await change(reopened.tasks[0]!, { done: false })).tasks
    expect((await list()).total).toBe(1)
    expect(open!.repeat).toMatchObject({ unit: 'day' })

    const kept = await change(open!, { done: true })
    await change(kept.created[0]!, { title: 'Changed' })
    const again = await change(kept.tasks[0]!, { done: false })
    expect((await list()).total).toBe(2)
    expect(again.tasks[0]!.repeat).toBeNull()
  })

  it('can reopen a task while changing the one it created', async () => {
    const [task] = await add({ title: 'Daily', repeat: { unit: 'day' } })
    const { tasks, created } = await change(task!, { done: true })
    const both = [
      { id: tasks[0]!.id, version: tasks[0]!.version, done: false },
      { id: created[0]!.id, version: 1, title: 'Changed' },
    ]
    await ok('tasks_update', { tasks: both })
    expect((await titles()).sort()).toEqual(['Changed', 'Daily'])
  })

  it('gives a repeat a date, and stops it when the date is cleared', async () => {
    const [task] = await add({ title: 'Daily', repeat: { unit: 'day' } })
    expect(task!.due).toBe((await list()).today)
    expect((await change(task!, { due: null })).tasks[0]!.repeat).toBeNull()
  })
})

describe('columns and categories', () => {
  it('are added, renamed, coloured and moved', async () => {
    await ok('task_column_edit', { action: 'add', name: 'Waiting' })
    const names = async () => (await list()).columns.map(({ name }) => name)
    expect(await names()).toEqual(['To do', 'Doing', 'Waiting', 'Done'])
    const waiting = (await list()).columns[2]!
    const place = { action: 'update', id: waiting.id, version: 1, name: 'Blocked', position: 0 }
    const moved = await ok<{ activityId: string }>('task_column_edit', place)
    expect(await names()).toEqual(['Blocked', 'To do', 'Doing', 'Done'])
    await ok('undo', { activityId: moved.activityId })
    expect(await names()).toEqual(['To do', 'Doing', 'Waiting', 'Done'])
    await ok('task_column_edit', {
      action: 'update',
      id: waiting.id,
      version: 3,
      name: 'Blocked',
      position: 0,
    })
    await refused(
      'task_column_edit',
      { action: 'update', id: waiting.id, version: 4, position: 0 },
      409,
      /already/,
    )

    const { category } = await ok<{ category: Named }>('task_category_edit', {
      action: 'add',
      name: 'Home',
    })
    await ok('task_category_edit', {
      action: 'update',
      id: category.id,
      version: 1,
      colour: 'green',
    })
    expect((await list()).categories).toMatchObject([{ name: 'Home', colour: 'green' }])
  })

  it('keep their tasks when deleted, and get them back when restored', async () => {
    const { category } = await ok<{ category: Named }>('task_category_edit', {
      action: 'add',
      name: 'Home',
    })
    await add({ title: 'One', column: 'doing', category: category.id })
    const column = await ok<{ activityId: string }>('task_column_edit', {
      action: 'delete',
      id: 'doing',
      version: 1,
    })
    await ok('task_category_edit', { action: 'delete', id: category.id, version: 1 })
    expect((await list()).tasks[0]).toMatchObject({ column: 'todo', category: null })
    await ok('undo', { activityId: column.activityId })
    expect((await list()).tasks[0]).toMatchObject({ column: 'doing' })
    expect(await titles({ category: category.id })).toEqual([])
  })

  it('always leave somewhere for open and done tasks', async () => {
    await refused(
      'task_column_edit',
      { action: 'delete', id: 'done', version: 1 },
      409,
      /done column/,
    )
    await ok('task_column_edit', { action: 'delete', id: 'doing', version: 1 })
    await refused(
      'task_column_edit',
      { action: 'delete', id: 'todo', version: 1 },
      409,
      /at least one/,
    )
  })
})

describe('the day', () => {
  it('follows the settings', async () => {
    const day = (timeZone: string) => ok('settings_update', { version: 1, timeZone, dryRun: true })
    expect(await day('Asia/Tokyo')).toMatchObject({ settings: { timeZone: 'Asia/Tokyo' } })
    await refused('settings_update', { version: 1, timeZone: 'Mars/Base' }, 400, /time zone/)
    await refused('settings_update', { version: 1, dayStart: 13 }, 400, /./)

    // These two are always on different dates.
    await ok('settings_update', { version: 1, timeZone: 'Pacific/Kiritimati' })
    const ahead = (await list()).today
    await ok('settings_update', { version: 2, timeZone: 'Pacific/Pago_Pago' })
    expect((await list()).today < ahead).toBe(true)
  })

  it('saves nothing on a dry run', async () => {
    const saved = await countSaved()
    await ok('tasks_add', { tasks: [{ title: 'One' }], dryRun: true })
    expect(await countSaved()).toBe(saved)
  })
})
