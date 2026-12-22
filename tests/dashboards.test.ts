import { describe, expect, it } from 'vitest'
import { ok, refused } from './helpers.js'

interface Box {
  x: number
  y: number
  w: number
  h: number
}
interface Widget {
  id: string
  title: string
  version: number
  position: Box
  phone: Box
}
interface Dashboard {
  id: string
  name: string
  version: number
  widgets: Widget[]
}

const read = async () => (await ok<{ dashboards: Dashboard[] }>('deck_overview', {})).dashboards
const names = async () => (await read()).map(({ name, widgets }) => [name, widgets.length])
const addDashboard = async (name: string) =>
  (await ok<{ dashboard: Dashboard }>('dashboard_edit', { action: 'add', name })).dashboard
const addWidgets = async (titles: string[], dashboard?: string) =>
  (
    await ok<{ widgets: Widget[] }>('widgets_add', {
      dashboard,
      widgets: titles.map((title) => ({ type: 'text', title, settings: { text: 'x' } })),
    })
  ).widgets

describe('several dashboards', () => {
  it('keep their own widgets', async () => {
    const work = await addDashboard(' Work ')
    await addWidgets(['A'])
    await addWidgets(['B', 'C'], work.id)
    expect(await names()).toEqual([
      ['Home', 1],
      ['Work', 2],
    ])
    // Each starts from its own top left corner.
    expect((await read())[1]!.widgets[0]).toMatchObject({ title: 'B', position: { x: 0, y: 0 } })
  })

  it('can be renamed, and undone', async () => {
    const renamed = await ok<{ activityId: string }>('dashboard_edit', {
      action: 'update',
      id: 'home',
      version: 1,
      name: 'House',
    })
    expect(await names()).toEqual([['House', 0]])
    await refused(
      'dashboard_edit',
      { action: 'update', id: 'home', version: 1, name: 'x' },
      409,
      /version 2/,
    )
    await ok('undo', { activityId: renamed.activityId })
    expect(await names()).toEqual([['Home', 0]])
  })

  it('take their widgets to the trash and back', async () => {
    const work = await addDashboard('Work')
    const [kept, deleted] = await addWidgets(['A', 'B'], work.id)
    await ok('widget_delete', { id: deleted!.id, version: 1 })
    await ok('dashboard_edit', { action: 'delete', id: work.id, version: 1 })
    expect(await names()).toEqual([['Home', 0]])

    await refused('widgets_add', { dashboard: work.id, widgets: [example] }, 409, /in the trash/)
    await refused('trash_restore', { type: 'widget', id: deleted!.id }, 409, /Restore that first/)
    await ok('trash_restore', { type: 'dashboard', id: work.id })
    await ok('trash_restore', { type: 'widget', id: deleted!.id })
    expect((await read())[1]!.widgets.map(({ id }) => id)).toEqual([kept!.id, deleted!.id])
  })

  it('stop at 20, even when restoring one', async () => {
    const first = await addDashboard('First')
    for (let count = 2; count < 20; count++) await addDashboard(`Number ${count}`)
    await refused('dashboard_edit', { action: 'add', name: 'Too many' }, 409, /up to 20/)
    await ok('dashboard_edit', { action: 'delete', id: first.id, version: 1 })
    await addDashboard('Last')
    await refused('trash_restore', { type: 'dashboard', id: first.id }, 409, /up to 20/)
  })

  it('cannot all be deleted', async () => {
    await refused(
      'dashboard_edit',
      { action: 'delete', id: 'home', version: 1 },
      409,
      /at least one/,
    )
  })

  it('can pass a widget from one to another', async () => {
    const work = await addDashboard('Work')
    await addWidgets(['B'], work.id)
    const [widget] = await addWidgets(['A'])
    await ok('widget_update', { id: widget!.id, version: 1, dashboard: work.id })
    expect(await names()).toEqual([
      ['Home', 0],
      ['Work', 2],
    ])
    expect((await read())[1]!.widgets.map(({ position }) => position.x)).toEqual([0, 4])
    const move = { id: widget!.id, version: 2, dashboard: 'nope' }
    await refused('widget_update', move, 404, /no dashboard/)
  })
})

const example = { type: 'text', settings: { text: 'x' } }

describe('the phone layout', () => {
  const phone = async () =>
    (await read())[0]!.widgets
      .toSorted((a, b) => a.phone.y - b.phone.y || a.phone.x - b.phone.x)
      .map(({ title, phone: { x, y, w } }) => [title, x, y, w])

  it('starts as one full-width column in desktop order', async () => {
    await addWidgets(['A', 'B', 'C'])
    expect(await phone()).toEqual([
      ['A', 0, 0, 4],
      ['B', 0, 3, 4],
      ['C', 0, 6, 4],
    ])
  })

  it('is arranged without changing the desktop, and puts new widgets last', async () => {
    const [a, b] = await addWidgets(['A', 'B'])
    const desktop = (await read())[0]!.widgets.map(({ position }) => position)
    const arranged = await ok<{ activityId: string }>('dashboard_arrange', {
      layout: 'phone',
      widgets: [
        { id: b!.id, version: 1, position: { x: 0, y: 0, w: 2, h: 3 } },
        { id: a!.id, version: 1, position: { x: 2, y: 0, w: 2, h: 3 } },
      ],
    })
    expect((await read())[0]!.widgets.map(({ position }) => position)).toEqual(desktop)
    const [c] = await addWidgets(['C'])
    const expected = [
      ['B', 0, 0, 2],
      ['A', 2, 0, 2],
      ['C', 0, 3, 4],
    ]
    expect(await phone()).toEqual(expected)

    // Moving things on the desktop leaves the phone alone.
    const top = { x: 0, y: 0, w: 12, h: 2 }
    await ok('dashboard_arrange', { widgets: [{ id: c!.id, version: 1, position: top }] })
    expect(await phone()).toEqual(expected)
    await refused('undo', { activityId: arranged.activityId }, 409, /changed again/)
  })

  it('is only four columns wide', async () => {
    const [a] = await addWidgets(['A'])
    const position = { x: 2, y: 0, w: 4, h: 3 }
    const input = { layout: 'phone', widgets: [{ id: a!.id, version: 1, position }] }
    await refused('dashboard_arrange', input, 400, /4 or less/)
  })

  it('refuses to arrange two dashboards at once', async () => {
    const work = await addDashboard('Work')
    const [a] = await addWidgets(['A'])
    const [b] = await addWidgets(['B'], work.id)
    const position = { x: 4, y: 0, w: 4, h: 3 }
    const widgets = [a, b].map((widget) => ({ id: widget!.id, version: 1, position }))
    await refused('dashboard_arrange', { widgets }, 400, /different dashboards/)
  })
})
