import type { Draft, RecordType, StoredRecord } from './store.js'

/**
 * Changes one of an ordered set of records, and its place in the order if `position` is given.
 * Only the records that differ are saved. Returns them all, in their new order.
 */
export function arrange<Data extends { order: number }>(
  draft: Draft,
  type: RecordType<Data>,
  records: StoredRecord<Data>[],
  id: string,
  changes: Partial<Data>,
  position: number | undefined,
): StoredRecord<Data>[] {
  const from = records.findIndex((record) => record.id === id)
  const moved = records.toSpliced(from, 1).toSpliced(position ?? from, 0, records[from]!)
  return moved.map((record, index) => {
    const data = {
      ...record.data,
      ...(record.id === id && changes),
      ...(position !== undefined && { order: index }),
    }
    return JSON.stringify(data) === JSON.stringify(record.data)
      ? record
      : draft.set(type, record, { data, deletedAt: null })
  })
}
