import { describe, expect, it } from 'vitest'
import { widgetTypes } from '../src/worker/registry.js'
import { stack } from '../src/shared/grid.js'
import { ok, refused, testEnv } from './helpers.js'

interface Widget {
  id: string
  type: string
  title: string
  version: number
  style: string
  settings: Record<string, unknown>
  position: { x: number; y: number; w: number; h: number }
}
interface Added {
  activityId: string
  widgets: Widget[]
}

const read = async () =>
  (await ok<{ dashboards: { widgets: Widget[] }[] }>('deck_overview', {})).dashboards[0]!.widgets
const add = (...widgets: object[]) => ok<Added>('widgets_add', { widgets })
const text = (content: string, more = {}) => ({
  type: 'text',
  settings: { text: content },
  ...more,
})
const rows = async () => (await read()).map(({ title, position: { x, y } }) => [title, x, y])

const examples: Record<string, object> = {
  agenda: { events: [{ title: 'Dentist', date: '2026-12-31', time: '09:30' }] },
  calendar_today: {},
  calendar_next: {},
  calendar_month: {},
  chart: { kind: 'line', points: [{ label: 'Mon', value: -1.5 }] },
  embed: { url: 'https://example.com/map' },
  html: { html: '<p>Hello</p>' },
  text: { text: 'Hello' },
  number: { value: 4.5 },
  list: { items: [{ text: 'Milk' }] },
  link: { label: 'Example', url: 'https://example.com' },
  notes: {},
  note_pinned: { note: 'any' },
  notes_recent: {},
  note_capture: {},
  image_rotation: {},
  link_tiles: { links: [{ label: 'News', url: 'https://example.com', icon: '📰' }] },
  tasks_due: {},
  tasks_column: {},
  tasks_count: {},
  image: { image: 'any' },
  tracker_attention: {},
  tracker_items: {},
  tracker_filter: {},
  habits_today: {},
  habit_streak: { habit: 'any' },
  habit_heatmap: { habit: 'any' },
}

describe('modules', () => {
  it('give every widget type a unique name, a screen file and a labelled form', async () => {
    const screens = Object.keys(import.meta.glob('../src/modules/*/ui.tsx'))
    const folders = Object.keys(import.meta.glob('../src/modules/*/module.ts'))
    expect(screens.length).toBe(folders.length)
    expect(new Set(widgetTypes.map(({ type }) => type)).size).toBe(widgetTypes.length)

    const { types } = await ok<{ types: { settings: { properties: object } }[] }>(
      'widget_types',
      {},
    )
    for (const { settings } of types) {
      for (const field of Object.values(settings.properties)) expect(field.title).toBeTruthy()
    }
  })

  it('accept an example of each widget and fill in its defaults', async () => {
    expect(Object.keys(examples).sort()).toEqual(widgetTypes.map(({ type }) => type).sort())
    const all = Object.entries(examples).map(([type, settings]) => ({ type, settings }))
    // One call adds up to 20.
    for (let from = 0; from < all.length; from += 20) await add(...all.slice(from, from + 20))
    const list = (await read()).find(({ type }) => type === 'list')!
    expect(list.settings).toEqual({ checklist: false, items: [{ text: 'Milk', done: false }] })
  })
})

describe('adding widgets', () => {
  it('gives a filter no box, unless another look is chosen', async () => {
    await add(
      { type: 'tracker_filter', settings: {} },
      { type: 'tracker_filter', settings: {}, style: 'card' },
      text('a'),
    )
    expect((await read()).map(({ style }) => style)).toEqual(['plain', 'card', 'card'])
  })

  it('uses free space, and undoes several as one change', async () => {
    await add(text('a', { title: 'A' }))
    const more = await add(...['B', 'C', 'D'].map((title) => text('x', { title })))
    expect(await rows()).toEqual([
      ['A', 0, 0],
      ['B', 4, 0],
      ['C', 8, 0],
      ['D', 0, 3],
    ])
    await ok('undo', { activityId: more.activityId })
    expect(await rows()).toEqual([['A', 0, 0]])
  })

  it('makes room at a chosen position', async () => {
    await add(text('a', { title: 'A' }))
    await add(text('b', { title: 'B', position: { x: 0, y: 0, w: 4, h: 2 } }))
    expect(await rows()).toEqual([
      ['B', 0, 0],
      ['A', 0, 2],
    ])
  })

  it.each([
    ['an unknown type', { type: 'nope', settings: {} }, /./],
    ['missing settings', { type: 'number', settings: {} }, /value/],
    ['unknown settings', { type: 'text', settings: { text: 'x', colour: 'red' } }, /colour/],
    [
      'a script link',
      { type: 'link', settings: { label: 'x', url: 'javascript:alert(1)' } },
      /url/,
    ],
    ['a widget off the edge', text('x', { position: { x: 8, y: 0, w: 6, h: 2 } }), /12 or less/],
  ])('refuses %s', async (_name, widget, message) => {
    // One bad widget stops the whole change.
    await refused('widgets_add', { widgets: [text('fine'), widget] }, 400, message)
  })
})

describe('changing widgets', () => {
  it('changes only the settings sent, and refuses an old version', async () => {
    const [widget] = (await add({ type: 'number', settings: { value: 1, unit: 'kg' } })).widgets
    const target = { id: widget!.id, version: 1 }
    const edited = await ok<{ activityId: string }>('widget_update', {
      ...target,
      settings: { value: 2 },
    })
    expect(await read()).toMatchObject([{ version: 2, settings: { value: 2, unit: 'kg' } }])
    await refused('widget_update', { ...target, title: 'Lost' }, 409, /version 2/)
    const wrong = { ...target, version: 2, settings: { value: 'x' } }
    await refused('widget_update', wrong, 400, /value/)
    await ok('undo', { activityId: edited.activityId })
    expect(await read()).toMatchObject([{ settings: { value: 1, unit: 'kg' } }])
  })

  it('deletes and restores', async () => {
    const [widget] = (await add(text('a', { title: 'A' }))).widgets
    await ok('widget_delete', { id: widget!.id, version: 1 })
    expect(await read()).toEqual([])
    // Something takes its place, so restoring it has to make room.
    await add(text('b', { title: 'B' }))
    await ok('trash_restore', { type: 'widget', id: widget!.id })
    expect((await rows()).map(([, x, y]) => `${x},${y}`)).toEqual(['0,0', '0,3'])
  })
})

describe('arranging', () => {
  it('moves others out of the way and undoes it as one change', async () => {
    const { widgets } = await add(text('a', { title: 'A' }), text('b', { title: 'B' }))
    const [a, b] = widgets
    const position = { x: 0, y: 0, w: 6, h: 2 }
    const moved = await ok<{ activityId: string; widgets: object[] }>('dashboard_arrange', {
      widgets: [{ id: b!.id, version: 1, position }],
    })
    expect(moved.widgets).toEqual([
      { id: b!.id, version: 2, position },
      { id: a!.id, version: 2, position: { x: 0, y: 2, w: 4, h: 3 } },
    ])
    expect(await rows()).toEqual([
      ['B', 0, 0],
      ['A', 0, 2],
    ])
    await ok('undo', { activityId: moved.activityId })
    expect(await rows()).toEqual([
      ['A', 0, 0],
      ['B', 4, 0],
    ])
  })

  it('refuses old versions, unknown widgets and moves that change nothing', async () => {
    const [widget] = (await add(text('a'))).widgets
    const { id, position } = widget!
    const arrange = (item: object) => ({ widgets: [{ id, version: 1, position, ...item }] })
    await refused('dashboard_arrange', arrange({}), 409, /already/)
    await refused('dashboard_arrange', arrange({ id: 'nope' }), 404, /no widget/)
    await ok('widget_update', { id, version: 1, title: 'New' })
    const right = { ...position, x: 4 }
    await refused('dashboard_arrange', arrange({ position: right }), 409, /version 2/)
  })
})

it('gives new versions when arranging, so the other layout can follow', async () => {
  const [a, b] = (
    await ok<{ widgets: Widget[] }>('widgets_add', { widgets: [text('a'), text('b')] })
  ).widgets
  const arrange = (layout: string, id: string, version: number, x: number) =>
    ok<{ widgets: { id: string; version: number }[] }>('dashboard_arrange', {
      layout,
      widgets: [{ id, version, position: { x, y: 0, w: 2, h: 2 } }],
    })
  const { widgets } = await arrange('desktop', a!.id, 1, 6)
  const version = (id: string) => widgets.find((widget) => widget.id === id)!.version
  expect(version(a!.id)).toBe(2)
  await arrange('phone', a!.id, version(a!.id), 2)
  await arrange('phone', b!.id, (await read()).find(({ id }) => id === b!.id)!.version, 0)
})

describe('the look of a widget', () => {
  interface Look {
    height: string
    style: string
    icon?: string
  }
  const looks = async () =>
    ((await read()) as unknown as Look[]).map(({ height, style, icon }) => [height, style, icon])

  it('fits its content unless it fills its box, and can be changed', async () => {
    const chart = { type: 'chart', settings: {} }
    const { widgets } = await add(text('a', { icon: 'home', style: 'plain' }), chart)
    expect(await looks()).toEqual([
      ['fit', 'plain', 'home'],
      ['fixed', 'card', undefined],
    ])
    const target = { id: widgets[0]!.id, version: 1 }
    const { activityId } = await ok<Added>('widget_update', {
      ...target,
      icon: null,
      height: 'fixed',
    })
    expect((await looks())[0]).toEqual(['fixed', 'plain', undefined])
    await ok('undo', { activityId })
    expect((await looks())[0]).toEqual(['fit', 'plain', 'home'])

    const fit = { id: widgets[1]!.id, version: 1, height: 'fit' }
    await refused('widget_update', fit, 400, /must be fixed/)
    await refused('widgets_add', { widgets: [{ ...chart, height: 'fit' }] }, 400, /must be fixed/)
    await refused('widgets_add', { widgets: [text('b', { icon: 'nope' })] }, 400, /icon/)
  })

  it('takes a chosen height when resized, even in the same place', async () => {
    const [widget] = (await add(text('a'))).widgets
    const { id, position } = widget!
    await ok('dashboard_arrange', { widgets: [{ id, version: 1, position, height: 'fixed' }] })
    expect((await looks())[0]![0]).toBe('fixed')
  })

  it('fits widgets saved before that was a choice, unless they fill their box', async () => {
    await add(text('a'), { type: 'chart', settings: {} })
    await testEnv.DB.prepare("UPDATE widgets SET data = json_remove(data, '$.height')").run()
    expect((await looks()).map(([height]) => height)).toEqual(['fit', 'fixed'])
  })

  it.each([{ time: '9am' }, { time: '24:00' }, { date: '31 December' }])(
    'refuses an agenda event with %o',
    async (wrong) => {
      const events = [{ title: 'x', date: '2026-12-31', ...wrong }]
      const widgets = [{ type: 'agenda', settings: { events } }]
      await refused('widgets_add', { widgets }, 400, /Use a/)
    },
  )
})

it('stacks widgets under those above them by their real heights', () => {
  const boxes = [
    { x: 0, w: 8, h: 10 },
    { x: 8, w: 4, h: 33 },
    { x: 0, w: 4, h: 7 },
    { x: 4, w: 8, h: 5 },
  ]
  expect(stack(boxes)).toEqual([0, 0, 10, 33])
})
