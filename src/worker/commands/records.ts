import { z } from 'zod'
import type { Actor } from './define.js'

const actorSchema = z.object({
  name: z.string(),
  via: z.enum(['ui', 'mcp']),
  client: z.string().nullable(),
})

export const noteSchema = z.object({
  id: z.string(),
  text: z.string(),
  version: z.number().int(),
  createdAt: z.string(),
  createdBy: actorSchema,
})

export const activitySchema = z.object({
  id: z.string(),
  command: z.string(),
  summary: z.string(),
  targetId: z.string(),
  at: z.string(),
  by: actorSchema,
})

export type Note = z.infer<typeof noteSchema>
export type Activity = z.infer<typeof activitySchema>

interface Row {
  id: string
  data: string
  version: number
  actor: string
  created_at: string
}

export function insertRecord(
  db: D1Database,
  record: { id: string; kind: 'note' | 'activity'; data: object; actor: Actor; now: string },
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO records (id, kind, data, actor, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
    )
    .bind(
      record.id,
      record.kind,
      JSON.stringify(record.data),
      JSON.stringify(record.actor),
      record.now,
    )
}

async function latest(db: D1Database, kind: 'note' | 'activity', limit: number): Promise<Row[]> {
  const { results } = await db
    .prepare(
      `SELECT id, data, version, actor, created_at FROM records
       WHERE kind = ?1 ORDER BY seq DESC LIMIT ?2`,
    )
    .bind(kind, limit)
    .all<Row>()
  return results
}

export async function latestNotes(db: D1Database, limit: number): Promise<Note[]> {
  return (await latest(db, 'note', limit)).map((row) =>
    noteSchema.parse({
      ...JSON.parse(row.data),
      id: row.id,
      version: row.version,
      createdAt: row.created_at,
      createdBy: JSON.parse(row.actor),
    }),
  )
}

export async function latestActivity(db: D1Database, limit: number): Promise<Activity[]> {
  return (await latest(db, 'activity', limit)).map((row) =>
    activitySchema.parse({
      ...JSON.parse(row.data),
      id: row.id,
      at: row.created_at,
      by: JSON.parse(row.actor),
    }),
  )
}

export async function countNotes(db: D1Database): Promise<number> {
  return (
    (await db
      .prepare(`SELECT COUNT(*) AS total FROM records WHERE kind = 'note'`)
      .first<number>('total')) ?? 0
  )
}
