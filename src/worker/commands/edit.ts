import { z } from 'zod'
import { CommandError } from './errors.js'

/**
 * Input for a tool that adds, updates and deletes one kind of thing. Sharing a tool keeps the
 * list short, because agents choose better from a short list.
 */
export const editTarget = (readWith: string) => ({
  action: z.enum(['add', 'update', 'delete']),
  id: z.string().min(1).max(100).optional().describe(`From ${readWith}. Not for add.`),
  version: z.number().int().min(1).optional().describe('The version last read. Not for add.'),
})

export function needTarget({
  id,
  version,
}: {
  id?: string | undefined
  version?: number | undefined
}) {
  if (id === undefined || version === undefined) {
    throw new CommandError('invalid_input', 'Say which one, with its id and version.')
  }
  return { id, version }
}
