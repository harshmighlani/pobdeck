import { noteType } from './notes.js'
import { settingsType } from './settings.js'
import type { RecordType } from './store.js'

/** Every kind of record the deck keeps. Undo and trash work for anything in this list. */
export const recordTypes: readonly RecordType[] = [
  noteType as unknown as RecordType,
  settingsType as unknown as RecordType,
]

export function recordType(name: string): RecordType {
  const type = recordTypes.find((candidate) => candidate.name === name)
  if (!type) throw new Error(`Unknown record type ${name}`)
  return type
}
