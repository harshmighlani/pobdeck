import type { ExportedNote } from './vault.js'

interface Exported {
  id: string
  deletedAt: string | null
  data: Record<string, unknown>
}

/** The live notes among everything that was exported, with their tags by name. */
export function exportedNotes(records: Record<string, Exported[]>): ExportedNote[] {
  const live = (name: string) => (records[name] ?? []).filter(({ deletedAt }) => deletedAt === null)
  const tags = new Map(live('note tag').map((tag) => [tag.id, tag.data]))
  const pathOf = (id: string, seen = new Set<string>()): string => {
    const tag = tags.get(id)
    if (!tag || seen.has(id)) return ''
    const around = tag.parent ? pathOf(String(tag.parent), seen.add(id)) : ''
    return [around, String(tag.name)].filter(Boolean).join('/')
  }
  return live('note').map(({ id, data }) => ({
    id,
    title: String(data.title ?? ''),
    text: String(data.text ?? ''),
    parent: (data.parent as string | null | undefined) ?? null,
    tags: ((data.tags as string[] | undefined) ?? []).map((tag) => pathOf(tag)).filter(Boolean),
  }))
}
