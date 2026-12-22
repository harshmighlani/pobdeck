import { z } from 'zod'
import { definePageOnly } from './define.js'
import { exportRecords } from './store.js'
import { recordType, recordTypes } from './types.js'

/**
 * Reads everything the owner has saved, a page at a time. It is for the download on the page:
 * agents have a tool for each kind of record, which says how to treat its text.
 */
export const exportRead = definePageOnly({
  name: 'export_read',
  title: 'Read records to export',
  description:
    'Read one kind of record, including those in the trash. Leave out type to list the kinds.',
  input: z.object({
    type: z.string().optional(),
    after: z.number().int().min(0).default(0).describe('Pass next from the page before.'),
  }),
  output: z.object({
    types: z.array(z.object({ name: z.string(), table: z.string(), hasFile: z.boolean() })),
    records: z.array(z.record(z.string(), z.unknown())),
    next: z.number().int().nullable(),
  }),
  run: async ({ type, after }, { db }) => ({
    types: recordTypes.map(({ name, table, hasFile = false }) => ({ name, table, hasFile })),
    ...(type ? await exportRecords(db, recordType(type), after) : { records: [], next: null }),
  }),
})
