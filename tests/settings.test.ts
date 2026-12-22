import { expect, it } from 'vitest'
import { command, countSaved, ok } from './helpers.js'

const read = async () =>
  (await ok<{ settings: { appearance: string; version: number } }>('deck_overview', {})).settings

it('follows the device until the appearance is changed, and can be undone', async () => {
  expect(await read()).toMatchObject({ appearance: 'system', version: 1 })
  const changed = await ok<{ activityId: string }>('settings_update', {
    version: 1,
    appearance: 'dark',
  })
  expect(await read()).toMatchObject({ appearance: 'dark', version: 2 })
  await ok('undo', { activityId: changed.activityId })
  expect(await read()).toMatchObject({ appearance: 'system', version: 3 })
  expect(await ok('trash_list', {})).toEqual({ items: [] })
})

it('refuses an unknown appearance or an old version', async () => {
  await ok('settings_update', { version: 1, appearance: 'dark' })
  const saved = await countSaved()
  const light = { version: 1, appearance: 'light' }
  expect((await command('settings_update', light)).status).toBe(409)
  expect((await command('settings_update', { version: 2, appearance: 'pink' })).status).toBe(400)
  expect(await countSaved()).toBe(saved)
})
