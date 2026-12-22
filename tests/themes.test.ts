import { describe, expect, it } from 'vitest'
import { contrast } from '../src/shared/theme.js'
import { ok, refused } from './helpers.js'

const light = {
  background: '#f2f7f2',
  surface: '#ffffff',
  panel: '#dcebdc',
  text: '#14291a',
  secondaryText: '#3f5a46',
  primary: '#1f6b3a',
  primaryText: '#ffffff',
  border: '#c5d6c8',
}
const dark = {
  background: '#0c1810',
  surface: '#13241a',
  panel: '#1f3a29',
  text: '#eef6ef',
  secondaryText: '#b4c9b9',
  primary: '#7fd69b',
  primaryText: '#0c1810',
  border: '#2f4d3a',
}
const forest = { name: 'Forest', light, dark }

interface Theme {
  id: string
  name: string
  version: number
  light: typeof light
}
const add = async () =>
  (await ok<{ theme: Theme }>('theme_edit', { action: 'add', ...forest })).theme
const deck = () =>
  ok<{ settings: { theme: string; appearance: string }; theme: Theme }>('deck_overview', {})

it('measures contrast as WCAG does', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21)
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
})

describe('themes', () => {
  it('start with the built-in ones', async () => {
    expect(await deck()).toMatchObject({ settings: { theme: 'fun' }, theme: { name: 'Fun' } })
    expect(await ok('themes_list', {})).toEqual({
      themes: [
        { id: 'fun', name: 'Fun', builtIn: true },
        { id: 'corporate', name: 'Corporate', builtIn: true },
      ],
    })
  })

  it('can be added, used and edited, keeping the appearance', async () => {
    const theme = await add()
    expect((await deck()).settings.theme).toBe('fun')
    await ok('settings_update', { version: 1, appearance: 'dark' })
    await ok('settings_update', { version: 2, theme: theme.id })
    await ok('theme_edit', {
      action: 'update',
      id: theme.id,
      version: 1,
      light: { border: '#ABCDEF' },
    })
    expect(await deck()).toMatchObject({
      settings: { appearance: 'dark' },
      theme: { name: 'Forest', corners: 'round', light: { ...light, border: '#abcdef' }, dark },
    })
  })

  it('are refused when something would be hard to see', async () => {
    const pale = { ...forest, light: { ...light, secondaryText: '#b0b0b0' } }
    await refused(
      'theme_edit',
      { action: 'add', ...pale },
      400,
      /light: secondaryText on background/,
    )
    await refused('theme_edit', { action: 'add', name: 'X', light }, 400, /needs: dark/)
    const theme = await add()
    const change = { id: theme.id, version: 1, dark: { primaryText: '#ffffff' } }
    await refused(
      'theme_edit',
      { action: 'update', ...change },
      400,
      /dark: primaryText on primary/,
    )
  })

  it.each(['red', '#fff', 'url(https://evil.example)', '#00000000'])(
    'refuse %s as a colour',
    async (border) => {
      await refused(
        'theme_edit',
        { action: 'add', ...forest, light: { ...light, border } },
        400,
        /#1a2b3c/,
      )
    },
  )

  it('cannot be deleted while in use, and Fun takes over if one goes', async () => {
    const added = await ok<{ theme: Theme; activityId: string }>('theme_edit', {
      action: 'add',
      ...forest,
    })
    const { id } = added.theme
    await ok('settings_update', { version: 1, theme: id })
    await refused('theme_edit', { action: 'delete', id, version: 1 }, 409, /is using/)
    await refused('settings_update', { version: 2, theme: 'nope' }, 404, /no theme/)
    await refused(
      'theme_edit',
      { action: 'update', id: 'fun', version: 1, name: 'x' },
      409,
      /Built-in/,
    )
    await ok('undo', { activityId: added.activityId })
    expect((await deck()).theme.id).toBe('fun')
  })
})
