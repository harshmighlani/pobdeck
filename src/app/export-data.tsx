import { useState } from 'react'
import { zip, type ZipFile } from '../shared/zip.js'
import { ErrorMessage, useAction } from './action.js'
import { runCommand } from './api.js'
import type { ExportedRecord } from './deck.js'
import { exporters } from './modules.js'
import { saveFile } from './save-file.js'

interface Page {
  types: { name: string; table: string; hasFile: boolean }[]
  records: ExportedRecord[]
  next: number | null
}

const ABOUT = `This is everything saved on your deck when you downloaded it.

data.json   Every record, by kind, with those in the trash marked by deletedAt.
notes       Your notes as Markdown, in folders, for other apps.
files       Your pictures. Each is named with its id in data.json.

It leaves out the history of changes, and the private addresses of calendars you follow.
`

async function collect(onProgress: (text: string) => void): Promise<ZipFile[]> {
  const encode = (text: string) => new TextEncoder().encode(text)
  const files: ZipFile[] = []
  const pictures = new Map<string, string>()
  const missing: string[] = []
  const records: Record<string, ExportedRecord[]> = {}
  const { types } = await runCommand<Page>('export_read')
  for (const { name, table, hasFile } of types) {
    const found: ExportedRecord[] = (records[name] = [])
    let after: number | null = 0
    while (after !== null) {
      const page: Page = await runCommand<Page>('export_read', { type: name, after })
      found.push(...page.records)
      after = page.next
      onProgress(`Read ${found.length} of ${name.replaceAll('_', ' ')}…`)
    }
    if (!hasFile) continue
    for (const [index, { id, data }] of found.entries()) {
      onProgress(`Copying file ${index + 1} of ${found.length}…`)
      const response = await fetch(`/files/${table}/${id}`)
      if (response.ok) {
        const kind = String(data.type).split('/')[1] ?? 'bin'
        const bytes = new Uint8Array(await response.arrayBuffer())
        const name = `files/${table}/${id}.${kind}`
        files.push({ name, bytes })
        pictures.set(id, name)
      } else if (response.status === 404) missing.push(`${table}/${id}`)
      // Stop, so that a download that is not complete does not look like a backup.
      else throw new Error('A picture could not be read, so nothing was saved. Try again.')
    }
  }
  for (const { path, text } of exporters.flatMap((write) => write(records, pictures))) {
    files.push({ name: path, bytes: encode(text) })
  }
  const data = { format: 'pobdeck-export-1', at: new Date().toISOString(), missing, records }
  return [
    { name: 'README.txt', bytes: encode(ABOUT) },
    { name: 'data.json', bytes: encode(JSON.stringify(data, null, 2)) },
    ...files,
  ]
}

export function ExportData() {
  const { busy, error, run } = useAction()
  const [progress, setProgress] = useState('')

  const download = () =>
    run(async () => {
      setProgress('')
      const now = new Date()
      const parts = zip(await collect(setProgress), now)
      const day = now.toISOString().slice(0, 10)
      saveFile(`pobdeck-${day}.zip`, new Blob(parts, { type: 'application/zip' }))
      setProgress('Saved to your downloads.')
    })

  return (
    <section className="grid gap-3">
      <h3 className="pds-card-title">Your data</h3>
      <p className="pds-hint">
        Download everything on the deck, with its pictures, as a ZIP. Keep it somewhere private.
      </p>
      <button
        type="button"
        className="pds-button pds-button-outline justify-self-start"
        disabled={busy}
        onClick={() => void download()}
      >
        {busy ? 'Collecting…' : 'Download my data'}
      </button>
      <p className="pds-hint" role="status">
        {!error && progress}
      </p>
      <ErrorMessage error={error} />
    </section>
  )
}
