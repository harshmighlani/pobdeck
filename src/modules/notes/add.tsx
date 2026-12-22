import { CommandFailure, runCommand } from '../../app/api.js'

/** Adds a note whose id is already chosen. If an earlier try got through after all, that is fine. */
export async function addOnce(note: { id: string } & Record<string, unknown>) {
  try {
    await runCommand('notes_add', note)
  } catch (error) {
    if (!(error instanceof CommandFailure && error.code === 'conflict')) throw error
    await runCommand('notes_list', { id: note.id }).catch(() => {
      throw error
    })
  }
}
