import { expect, it } from 'vitest'
import { countSaved, ok, refused } from './helpers.js'

interface Result {
  type: string
  id: string
  title: string
  excerpt: string
}
const find = async (query: string, limit?: number) =>
  (await ok<{ results: Result[] }>('search', { query, limit })).results
const titles = async (query: string) => (await find(query)).map(({ title }) => title).sort()

it('finds notes, widgets and dashboards that contain every word', async () => {
  await ok('notes_add', { text: 'Buy oat milk\nand “good” bread' })
  await ok('notes_add', { text: 'Buy stamps' })
  await ok('dashboard_edit', { action: 'add', name: 'Milk round' })
  const items = [{ text: 'Milk the cow' }]
  await ok('widgets_add', { widgets: [{ type: 'list', title: 'Farm', settings: { items } }] })

  expect((await find('MILK')).map(({ type }) => type).sort()).toEqual([
    'dashboard',
    'note',
    'widget',
  ])
  expect(await titles('bread buy')).toEqual(['Buy oat milk and “good” bread'])
  expect(await titles('“good”')).toHaveLength(1)
  expect(await find('milk', 1)).toHaveLength(1)
  expect((await find('cow'))[0]).toMatchObject({ title: 'Farm', excerpt: 'Milk the cow' })
})

it('treats wildcards as text and ignores the names of settings', async () => {
  await ok('notes_add', { text: '50% done' })
  await ok('widgets_add', { widgets: [{ type: 'text', settings: { text: 'hello' } }] })
  expect(await titles('0%')).toEqual(['50% done'])
  expect(await titles('h_llo')).toEqual([])
  expect(await titles('settings')).toEqual([])
  expect(await titles('text')).toEqual([])
})

it('leaves out the trash, and widgets on a dashboard in the trash', async () => {
  const { note } = await ok<{ note: { id: string } }>('notes_add', { text: 'secret plan' })
  const { dashboard } = await ok<{ dashboard: { id: string } }>('dashboard_edit', {
    action: 'add',
    name: 'Old',
  })
  const widgets = [{ type: 'text', settings: { text: 'secret widget' } }]
  await ok('widgets_add', { dashboard: dashboard.id, widgets })
  expect(await titles('secret')).toHaveLength(2)
  await ok('notes_organise', { action: 'delete', notes: [note.id] })
  await ok('dashboard_edit', { action: 'delete', id: dashboard.id, version: 1 })
  expect(await titles('secret')).toEqual([])
})

it('refuses an empty search or too many words', async () => {
  await refused('search', { query: '  ' }, 400, /./)
  await refused('search', { query: 'a b c d e f g h i' }, 400, /up to 8 words/)
})

it('checks a dry run as strictly as a real change', async () => {
  const { note } = await ok<{ note: { id: string } }>('notes_add', { text: 'One' })
  const saved = await countSaved()
  const edit = { id: note.id, text: 'Two', dryRun: true }
  expect(await ok('notes_update', { ...edit, version: 1 })).toMatchObject({
    dryRun: true,
    note: { text: 'Two', version: 2 },
  })
  expect(await countSaved()).toBe(saved)
  expect(await find('one')).toHaveLength(1)
  await refused('notes_update', { ...edit, version: 5 }, 409, /version 1/)
})

it('reads the whole of a result, unless it is in the trash', async () => {
  const text = `Long note ${'word '.repeat(100)}end`
  const { note } = await ok<{ note: { id: string } }>('notes_add', { text })
  const [found] = await find('end')
  const target = { type: found!.type, id: found!.id }
  expect(await ok('record_read', target)).toMatchObject({ id: note.id, version: 1, data: { text } })
  await refused('record_read', { ...target, type: 'poem' }, 404, /poem/)
  await refused('record_read', { ...target, id: 'nope' }, 404, /no note/)
  await ok('notes_organise', { action: 'delete', notes: [note.id] })
  await refused('record_read', target, 404, /trash/)
})
