import type { DeckEnv } from './env.js'
import { modules } from './registry.js'

/** Runs what modules do on a schedule. One that fails does not stop the others. */
export async function runScheduled(env: DeckEnv): Promise<void> {
  const context = { db: env.DB, files: env.FILES ?? null, now: new Date().toISOString() }
  for (const { name, scheduled } of modules) {
    await scheduled?.(context).catch((error) => console.error(`${name} failed on schedule`, error))
  }
}
