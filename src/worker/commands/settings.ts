import { z } from 'zod'
import { defineWrite } from './define.js'
import { findRecord, recordFields, type RecordType, type StoredRecord } from './store.js'

const SETTINGS_ID = 'deck'

const settingsData = z.object({ appearance: z.enum(['system', 'light', 'dark']) })
type SettingsData = z.infer<typeof settingsData>

export const settingsType: RecordType<SettingsData> = {
  name: 'settings',
  table: 'settings',
  schema: settingsData,
  title: ({ appearance }) => `Appearance: ${appearance}`,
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

export const settingsUpdate = defineWrite({
  name: 'settings_update',
  title: 'Change deck settings',
  description:
    'Change the deck’s settings. Read them with deck_overview first and pass their version. Appearance applies to every device the deck is open on; system follows each device’s own light or dark setting.',
  input: z.object({
    version: z.number().int().min(1).describe('The settings version you last read.'),
    appearance: settingsData.shape.appearance.describe('Light, dark, or follow the device.'),
  }),
  output: z.object({ settings: settingsSchema }),
  destructive: true,
  async prepare({ version, ...data }, { db }, draft) {
    const before = await findRecord(db, settingsType, SETTINGS_ID)
    return {
      summary: 'Changed the settings',
      result: { settings: toSettings(draft.update(settingsType, before, version, data)) },
    }
  },
})
