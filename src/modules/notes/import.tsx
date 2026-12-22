import { useRef, useState, type ChangeEvent } from 'react'
import { ErrorMessage, useAction } from '../../app/action.js'
import { runCommand } from '../../app/api.js'
import { useDeck } from '../../app/deck.js'
import { readFile } from './files.js'
import { MAX_TEXT } from './limits.js'

export function ImportButton() {
  const input = useRef<HTMLInputElement>(null)
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const [done, setDone] = useState('')

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    // So that choosing the same file again counts as a change.
    event.target.value = ''
    setDone('')
    void run(async () => {
      const read = await Promise.all(
        files.map(async (file) => ({ name: file.name, ...readFile(file.name, await file.text()) })),
      )
      const long = read.find(({ text }) => text.length > MAX_TEXT)
      if (long) {
        throw new Error(
          `${long.name} is too long. A note can be up to ${MAX_TEXT.toLocaleString()} characters, so nothing was added.`,
        )
      }
      let added = 0
      try {
        for (const { title, text } of read) {
          await runCommand('notes_add', { title, text })
          added++
        }
      } finally {
        if (added > 0) {
          setDone(added === 1 ? 'Added 1 note.' : `Added ${added} notes.`)
          await refresh()
        }
      }
    })
  }

  return (
    <div className="grid gap-2">
      <input
        ref={input}
        type="file"
        accept=".md,.markdown,.txt"
        multiple
        hidden
        onChange={choose}
      />
      <button
        type="button"
        className="pds-button justify-self-start"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {busy ? 'Adding…' : 'Import Markdown files'}
      </button>
      <p className="pds-hint" role="status">
        {done}
      </p>
      <ErrorMessage error={error} />
    </div>
  )
}
