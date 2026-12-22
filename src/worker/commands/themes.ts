import { z } from 'zod'
import {
  BUILT_IN_THEMES,
  contrastProblems,
  THEME_COLOURS,
  type ColourName,
  type CustomTheme,
} from '../../shared/theme.js'
import { defineRead, defineWrite } from './define.js'
import { CommandError } from './errors.js'
import { readSettings } from './settings.js'
import { findRecord, listRecords, type RecordType, type StoredRecord } from './store.js'

const MAX_THEMES = 50

const colour = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1a2b3c.')
  .toLowerCase()
const colours = z.object(
  Object.fromEntries(
    Object.entries(THEME_COLOURS).map(([name, purpose]) => [name, colour.describe(purpose)]),
  ) as Record<ColourName, typeof colour>,
)
const name = z.string().trim().min(1).max(50)
const corners = z.enum(['round', 'square'])

const themeData = z.object({ name, corners, light: colours, dark: colours })

async function checkRoom(db: D1Database) {
  if ((await listRecords(db, themeType, 'live', MAX_THEMES)).length >= MAX_THEMES) {
    throw new CommandError('conflict', `A deck holds up to ${MAX_THEMES} themes.`)
  }
}

export const themeType: RecordType<CustomTheme> = {
  name: 'theme',
  table: 'themes',
  schema: themeData,
  title: (theme) => theme.name,
  checkRestore: checkRoom,
}

/** Built-in themes have a name only. Their colours are part of the page. */
export const themeSchema = themeData.partial().extend({
  id: z.string(),
  name: z.string(),
  builtIn: z.boolean(),
  version: z.number().int().optional(),
})

const builtIn = BUILT_IN_THEMES.map((theme) => ({ ...theme, builtIn: true }))

const toTheme = ({ id, version, data }: StoredRecord<CustomTheme>) => ({
  id,
  version,
  builtIn: false,
  ...data,
})

async function readThemes(db: D1Database) {
  const custom = await listRecords(db, themeType, 'live', MAX_THEMES)
  return [...builtIn, ...custom.reverse().map(toTheme)]
}

/** The theme with this id, or Fun if it has been deleted. */
export async function resolveTheme(db: D1Database, id: string) {
  return (await readThemes(db)).find((theme) => theme.id === id) ?? builtIn[0]!
}

function checkContrast(theme: CustomTheme): CustomTheme {
  const problems = (['light', 'dark'] as const).flatMap((mode) =>
    contrastProblems(theme[mode]).map((problem) => `${mode}: ${problem}`),
  )
  if (problems.length === 0) return theme
  throw new CommandError(
    'invalid_input',
    `Some text or buttons would be hard to see, so nothing was saved. ${problems.join(' ')}`,
  )
}

export const themesList = defineRead({
  name: 'themes_list',
  title: 'List themes',
  description:
    'List the themes this deck can use, with the colours of the custom ones. To switch theme, pass its id to settings_update.',
  input: z.object({}),
  output: z.object({ themes: z.array(themeSchema) }),
  run: async (_input, { db }) => ({ themes: await readThemes(db) }),
})

export const themeAdd = defineWrite({
  name: 'theme_add',
  title: 'Add a theme',
  description:
    'Create a custom theme with colours for light and dark. Refused if text or buttons would be hard to see: text and secondaryText need a contrast of 4.5 on background, surface and panel, primaryText needs 4.5 on primary, and primary needs 3 on background and surface. The deck keeps its current theme until you pass the new id to settings_update.',
  input: themeData.extend({ corners: corners.default('round') }),
  output: z.object({ theme: themeSchema }),
  destructive: false,
  async prepare(theme, { db }, draft) {
    await checkRoom(db)
    return {
      summary: 'Added a theme',
      result: { theme: toTheme(draft.create(themeType, checkContrast(theme))) },
    }
  },
})

const target = {
  id: z.string().min(1).max(100).describe('The id of a custom theme.'),
  version: z.number().int().min(1).describe('The version you last read.'),
}

async function findTheme(db: D1Database, id: string) {
  if (builtIn.some((theme) => theme.id === id)) {
    throw new CommandError('conflict', 'Built-in themes cannot be changed. Add a new one instead.')
  }
  return findRecord(db, themeType, id)
}

export const themeUpdate = defineWrite({
  name: 'theme_update',
  title: 'Edit a theme',
  description:
    'Change a custom theme. Read it with themes_list first and pass its version. Send only what should change. The same contrast rules apply as for theme_add.',
  input: z.object({
    ...target,
    name: name.optional(),
    corners: corners.optional(),
    light: colours.partial().optional(),
    dark: colours.partial().optional(),
  }),
  output: z.object({ theme: themeSchema }),
  destructive: true,
  async prepare({ id, version, ...changes }, { db }, draft) {
    const before = await findTheme(db, id)
    const theme = themeData.parse({
      name: changes.name ?? before.data.name,
      corners: changes.corners ?? before.data.corners,
      light: { ...before.data.light, ...changes.light },
      dark: { ...before.data.dark, ...changes.dark },
    })
    return {
      summary: 'Edited a theme',
      result: { theme: toTheme(draft.update(themeType, before, version, checkContrast(theme))) },
    }
  },
})

export const themeDelete = defineWrite({
  name: 'theme_delete',
  title: 'Delete a theme',
  description:
    'Move a custom theme to the trash. Refused while the deck is using it. It can be restored with undo or trash_restore.',
  input: z.object(target),
  output: z.object({ id: z.string() }),
  destructive: true,
  async prepare({ id, version }, { db }, draft) {
    const [before, settings] = await Promise.all([findTheme(db, id), readSettings(db)])
    if (settings.theme === id) {
      throw new CommandError('conflict', 'The deck is using this theme. Switch to another first.')
    }
    draft.trash(themeType, before, version)
    return { summary: 'Deleted a theme', result: { id } }
  },
})
