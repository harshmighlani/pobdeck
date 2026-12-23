import { z } from 'zod'
import { isTimeZone, todayIn } from '../../shared/dates.js'
import { defineWrite } from './define.js'
import { CommandError } from './errors.js'
import { findRecord, recordFields, type RecordType, type StoredRecord } from './store.js'
import { resolveTheme } from './themes.js'

const SETTINGS_ID = 'deck'
const MAX_DECK_NAME = 40

const settingsData = z.object({
  // Settings saved before a deck could be named have none.
  name: z.string().default('My Deck'),
  appearance: z.enum(['system', 'light', 'dark']),
  // Settings saved before themes existed have none.
  theme: z.string().default('fun'),
  // Settings saved before there were tasks have neither of these.
  timeZone: z.string().default('Europe/London'),
  dayStart: z.number().int().default(0),
})
type SettingsData = z.infer<typeof settingsData>

export const settingsType: RecordType<SettingsData> = {
  name: 'settings',
  table: 'settings',
  schema: settingsData,
  title: ({ name }) => name,
}

export const agentEmailData = z.object({ name: z.string(), to: z.string(), from: z.string() })

export const agentEmailType: RecordType<z.infer<typeof agentEmailData>> = {
  name: 'agent_email',
  table: 'agent_email',
  schema: agentEmailData,
  title: () => 'Email to your agent',
  unlisted: true,
  ownerOnly: true,
}

export const settingsSchema = settingsData.extend({
  version: recordFields.version,
  updatedAt: recordFields.updatedAt,
  updatedBy: recordFields.updatedBy,
})

const toSettings = ({ data, ...record }: StoredRecord<SettingsData>) =>
  settingsSchema.parse({ ...record, ...data })

export const readSettings = async (db: D1Database) =>
  toSettings(await findRecord(db, settingsType, SETTINGS_ID))

/** Today's date for the owner, wherever the Worker or the agent is. */
export async function readToday(db: D1Database, now: string): Promise<string> {
  return todayIn(await readSettings(db), new Date(now))
}

export const settingsUpdate = defineWrite({
  name: 'settings_update',
  title: 'Change deck settings',
  description:
    'Change the deck’s settings. Read them with deck_overview first and pass their version. Send only what should change. Appearance applies to every device the deck is open on; system follows each device’s own light or dark setting.',
  input: z.object({
    version: z.number().int().min(1).describe('The settings version you last read.'),
    name: z
      .string()
      .trim()
      .min(1)
      .max(MAX_DECK_NAME)
      .optional()
      .describe('What the deck is called, at the top of every page.'),
    appearance: settingsData.shape.appearance
      .optional()
      .describe('Light, dark, or follow the device.'),
    theme: z.string().min(1).max(100).optional().describe('A theme id from themes_list.'),
    timeZone: z
      .string()
      .max(100)
      .refine(isTimeZone, 'Use a time zone name such as Europe/London.')
      .optional()
      .describe('Decides what day it is, as a name such as Europe/London.'),
    dayStart: z
      .number()
      .int()
      .min(0)
      .max(12)
      .optional()
      .describe('The hour a new day starts. At 4, a task ticked at 2am counts for the day before.'),
  }),
  output: z.object({ settings: settingsSchema }),
  destructive: true,
  async prepare({ version, name, appearance, theme, timeZone, dayStart }, { db }, draft) {
    const before = await findRecord(db, settingsType, SETTINGS_ID)
    if (theme !== undefined && (await resolveTheme(db, theme)).id !== theme) {
      throw new CommandError('not_found', 'There is no theme with this id. See themes_list.')
    }
    const data = {
      name: name ?? before.data.name,
      appearance: appearance ?? before.data.appearance,
      theme: theme ?? before.data.theme,
      timeZone: timeZone ?? before.data.timeZone,
      dayStart: dayStart ?? before.data.dayStart,
    }
    return {
      summary: 'Changed the settings',
      result: { settings: toSettings(draft.update(settingsType, before, version, data)) },
    }
  },
})
