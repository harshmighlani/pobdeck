import { z } from 'zod'
import { definePageOnly } from './define.js'
import { CommandError } from './errors.js'
import { fileKey, findRecord } from './store.js'
import { recordType, recordTypes } from './types.js'

/**
 * Permanent deletion. It removes the items and every saved state of them, so it cannot be undone.
 * Agents are not offered it. The activity log keeps who changed what kind of item and when.
 */
export const trashErase = definePageOnly({
  name: 'trash_erase',
  title: 'Delete items in the trash for good',
  description:
    'Permanently delete items that are in the trash, with their history. A dashboard takes its widgets with it.',
  input: z.object({
    items: z
      .array(z.object({ type: z.string().max(100), id: z.string().min(1).max(100) }))
      .min(1)
      .max(100),
  }),
  output: z.object({ erased: z.number().int() }),
  async run({ items }, { db, files, now, actor }) {
    const records = await Promise.all(
      items.map(async ({ type: name, id }) => {
        const type = recordType(name)
        if ((await findRecord(db, type, id)).deletedAt === null) {
          throw new CommandError('conflict', `This ${name} is not in the trash.`)
        }
        return { type, id }
      }),
    )
    const groups = [...Map.groupBy(records, ({ type }) => type)].map(([type, group]) => ({
      type,
      ids: [...new Set(group.map(({ id }) => id))],
    }))
    const total = groups.reduce((sum, { ids }) => sum + ids.length, 0)

    const inTrash = groups.map(
      ({ type }, index) =>
        `(SELECT COUNT(*) FROM ${type.table} WHERE deleted_at IS NOT NULL
          AND id IN (SELECT value FROM json_each(?${index + 7})))`,
    )
    const statements = [
      // A missing summary fails, and so cancels everything, if an item was restored meanwhile.
      db
        .prepare(
          `INSERT INTO activity (id, command, summary, actor, created_at)
           VALUES (?1, ?2, CASE WHEN ${inTrash.join(' + ')} = ?6 THEN ?3 END, ?4, ?5)`,
        )
        .bind(
          crypto.randomUUID(),
          'trash_erase',
          total === 1
            ? `Permanently deleted a ${groups[0]!.type.name}`
            : `Permanently deleted ${total} items`,
          JSON.stringify(actor),
          now,
          total,
          ...groups.map(({ ids }) => JSON.stringify(ids)),
        ),
      ...groups.flatMap(({ type, ids }) => {
        const list = JSON.stringify(ids)
        const contents = recordTypes.flatMap((child) =>
          child.belongsTo?.type === type.name
            ? erase(db, child.name, child.table, child.belongsTo.id, list)
            : [],
        )
        const companion = type.companion
          ? [
              db
                .prepare(
                  `DELETE FROM ${type.companion} WHERE record_id IN (SELECT value FROM json_each(?1))`,
                )
                .bind(list),
            ]
          : []
        return [...contents, ...companion, ...erase(db, type.name, type.table, 'id', list)]
      }),
    ]
    try {
      await db.batch(statements)
    } catch (error) {
      if (/NOT NULL constraint failed: activity\.summary/.test(String(error))) {
        throw new CommandError('conflict', 'The trash has changed, so nothing was deleted.')
      }
      throw error
    }
    const keys = groups.flatMap(({ type, ids }) =>
      type.hasFile ? ids.map((id) => fileKey(type, id)) : [],
    )
    // The records are gone by now, so a failure here leaves a file that nothing points at.
    if (files && keys.length > 0) await files.delete(keys)
    return { erased: total }
  },
})

/** Deletes the records whose `column` is in the list, history first because it is found by them. */
function erase(db: D1Database, name: string, table: string, column: string, list: string) {
  const chosen = `${column} IN (SELECT value FROM json_each(?1))`
  return [
    db
      .prepare(
        `DELETE FROM changes WHERE record_type = ?2
         AND record_id IN (SELECT id FROM ${table} WHERE ${chosen})`,
      )
      .bind(list, name),
    db.prepare(`DELETE FROM ${table} WHERE ${chosen}`).bind(list),
  ]
}
