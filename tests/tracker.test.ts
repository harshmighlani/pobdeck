import { expect, it } from 'vitest'
import { ok, refused } from './helpers.js'

interface Item {
  id: string
  version: number
  title: string
  group: string
  status: string
  date: string | null
  doneAt: string | null
}
interface List {
  counts: Record<string, number>
  groups: { id: string; name: string }[]
  items: Item[]
}
const list = (input: object = {}) => ok<List>('tracker_list', input)
const save = (...items: object[]) =>
  ok<{ items: Item[]; activityId: string }>('tracker_save', { items })
const titles = async (input: object = {}) => (await list(input)).items.map(({ title }) => title)

const examples = [
  { title: 'Parcel', group: 'Home', status: 'waiting', date: '2027-01-09' },
  { title: 'Renewal', group: 'Money', status: 'needs_you' },
  { title: 'Boiler', group: 'Home', date: '2027-01-02' },
  { title: 'Form', group: 'Money', status: 'needs_you', date: '2027-02-01' },
]

it('lists what needs the owner first, then what is soonest', async () => {
  await save(...examples)
  expect(await titles()).toEqual(['Form', 'Renewal', 'Boiler', 'Parcel'])
  expect(await titles({ status: 'needs_you' })).toEqual(['Form', 'Renewal'])
  expect(await titles({ group: 'Home' })).toEqual(['Boiler', 'Parcel'])
  const { counts, groups } = await list({ status: 'waiting', limit: 1 })
  expect(counts).toEqual({ needs_you: 2, watching: 1, waiting: 1 })
  expect(groups.map(({ name }) => name)).toEqual(['Home', 'Money'])
  const overview = await ok<{ modules: { tracker: List } }>('deck_overview', {})
  expect(overview.modules.tracker.items).toHaveLength(4)
})

it('adds and updates several as one change', async () => {
  const [parcel, renewal] = (await save(...examples)).items
  const { activityId } = await save(
    { id: parcel!.id, version: 1, headline: 'Out for delivery' },
    { id: renewal!.id, version: 1, status: 'done' },
    { title: 'New' },
  )
  expect(await titles()).toEqual(['Form', 'Boiler', 'Parcel', 'New'])
  expect((await list({ group: 'Other' })).items).toMatchObject([
    { title: 'New', status: 'watching', date: null },
  ])
  await ok('undo', { activityId })
  expect(await titles()).toEqual(['Form', 'Renewal', 'Boiler', 'Parcel'])
})

it('keeps done items, and can reopen them', async () => {
  const [item] = (await save({ title: 'Parcel', status: 'watching' })).items
  const [done] = (await save({ id: item!.id, version: 1, status: 'done' })).items
  expect(done!.doneAt).toBeTruthy()
  expect([await titles(), await titles({ status: 'done' })]).toEqual([[], ['Parcel']])
  // The same thing can be tracked again once the last one is over.
  await save({ title: 'Parcel' })
  const [open] = (await save({ id: item!.id, version: 2, status: 'waiting' })).items
  expect(open!.doneAt).toBeNull()
})

it('refuses duplicates, and says how to update instead', async () => {
  const [item] = (await save({ title: 'Parcel' })).items
  const again = { items: [{ title: 'parcel ' }] }
  await refused('tracker_save', again, 409, new RegExp(`id ${item!.id} and version 1`))
  await refused('tracker_save', { items: [{ title: 'A' }, { title: 'a' }] }, 409, /twice/)
})

it('refuses what is missing, out of date, unchanged or unsafe', async () => {
  const [item] = (await save({ title: 'Parcel' })).items
  const send = (values: object) => ({ items: [{ id: item!.id, version: 1, ...values }] })
  await refused('tracker_save', send({ version: 2, headline: 'x' }), 409, /version 1/)
  await refused('tracker_save', send({ version: undefined }), 400, /version/)
  await refused('tracker_save', send({ title: 'Parcel' }), 409, /Nothing is different/)
  await refused('tracker_save', send({ url: 'javascript:alert(1)' }), 400, /./)
  await refused('tracker_save', send({ date: 'soon' }), 400, /date/)
  await refused('tracker_save', { items: [{ headline: 'x' }] }, 400, /title/)
  await refused('tracker_save', { items: [{ id: 'nope', version: 1 }] }, 404, /no tracked item/)
})

it('deletes to the trash, and is found by search', async () => {
  const [item] = (await save({ title: 'Parcel', details: 'A blue lamp', status: 'waiting' })).items
  const find = async (query: string) =>
    (await ok<{ results: unknown[] }>('search', { query })).results.length
  expect([await find('lamp'), await find('waiting')]).toEqual([1, 0])
  await ok('tracker_delete', { id: item!.id, version: 1 })
  expect(await titles()).toEqual([])
  await ok('trash_restore', { type: 'tracked item', id: item!.id })
  expect(await titles()).toEqual(['Parcel'])
})

it('takes an empty date, or the word null, as no date', async () => {
  const { items } = await save({ title: 'A', date: '' }, { title: 'B', date: 'null' })
  expect(items.map(({ date }) => date)).toEqual([null, null])
})
