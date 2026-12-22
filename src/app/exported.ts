import { runCommand } from './api.js'
import type { ExportedRecord } from './deck.js'

interface Page {
  types: { name: string; table: string; hasFile: boolean }[]
  records: ExportedRecord[]
  next: number | null
}

export const readExportTypes = async () => (await runCommand<Page>('export_read')).types

/** Every record of one type, a page at a time. */
export async function readExported(
  type: string,
  onProgress: (count: number) => void,
): Promise<ExportedRecord[]> {
  const found: ExportedRecord[] = []
  let after: number | null = 0
  while (after !== null) {
    const page: Page = await runCommand<Page>('export_read', { type, after })
    found.push(...page.records)
    after = page.next
    onProgress(found.length)
  }
  return found
}
