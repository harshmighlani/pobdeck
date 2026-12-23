import { version } from '../package.json'
import { expect, it } from 'vitest'
import { command, configuredEnv, countSaved, ok, refused, send, signToken } from './helpers.js'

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

it('is called My Deck until it is given another name', async () => {
  expect(await read()).toMatchObject({ name: 'My Deck' })
  await ok('settings_update', { version: 1, name: '  Home base ' })
  expect(await read()).toMatchObject({ name: 'Home base', appearance: 'system' })
  await refused('settings_update', { version: 2, name: ' ' }, 400, /invalid_input/)
  await refused('settings_update', { version: 2, name: 'x'.repeat(41) }, 400, /invalid_input/)
})

it('installs under its own name, and only for the owner', async () => {
  await ok('settings_update', { version: 1, name: 'Home base' })
  const env = {
    ...configuredEnv,
    ASSETS: {
      fetch: async () => Response.json({ name: 'POBdeck', id: '/' }),
    } as unknown as Fetcher,
  }
  const headers = { 'Cf-Access-Jwt-Assertion': await signToken() }
  const response = await send('/manifest.webmanifest', { headers }, { env })
  expect(await response.json()).toEqual({ name: 'Home base', short_name: 'Home base', id: '/' })
  expect((await send('/manifest.webmanifest', {}, { env })).status).toBe(401)
})

it('says which release is running', async () => {
  expect(await ok('deck_overview', {})).toMatchObject({ release: version })
})
