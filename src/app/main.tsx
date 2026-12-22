import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { runCommand, type Activity, type Actor, type Note } from './api.js'
import { mount } from './mount.js'

const REFRESH_MS = 3000

interface Deck {
  noteCount: number
  notes: Note[]
  activity: Activity[]
}

const describe = (actor: Actor) =>
  actor.via === 'mcp' ? `${actor.client ?? 'An agent'}, for ${actor.name}` : actor.name

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function App() {
  const [deck, setDeck] = useState<Deck | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const latestRequest = useRef(0)

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current
    try {
      const [overview, log] = await Promise.all([
        runCommand<Omit<Deck, 'activity'>>('deck_overview', { limit: 20 }),
        runCommand<Pick<Deck, 'activity'>>('activity_list', { limit: 20 }),
      ])
      if (request !== latestRequest.current) return
      setDeck({ ...overview, ...log })
      setLoadError(null)
    } catch (error) {
      if (request === latestRequest.current) setLoadError((error as Error).message)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => {
      if (!document.hidden) void refresh()
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [refresh])

  return (
    <main className="mx-auto grid max-w-5xl gap-8 p-4 sm:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="pds-page-title">POBdeck</h1>
          <p className="pds-hint mt-2">Add a note here, or ask an agent to add one over MCP.</p>
        </div>
        <div className="pds-panel min-w-32">
          <p className="pds-label">Notes</p>
          <p className="pds-metric">{deck?.noteCount ?? '–'}</p>
        </div>
      </header>

      {loadError && (
        <p className="pds-alert" role="alert">
          {loadError}
        </p>
      )}

      <div className="grid items-start gap-6 md:grid-cols-[3fr_2fr]">
        <section className="pds-card grid gap-6" aria-labelledby="notes-title">
          <h2 id="notes-title" className="pds-card-title">
            Notes
          </h2>
          <AddNote onAdded={refresh} />
          {deck?.notes.length === 0 && <p className="pds-hint">No notes yet.</p>}
          <ul className="grid gap-3">
            {deck?.notes.map((note) => (
              <li key={note.id} className="pds-panel">
                <p className="break-words whitespace-pre-wrap">{note.text}</p>
                <p className="pds-hint mt-2 break-words">
                  {describe(note.createdBy)} · {formatTime(note.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="pds-card grid gap-4" aria-labelledby="activity-title">
          <h2 id="activity-title" className="pds-card-title">
            Activity
          </h2>
          {deck?.activity.length === 0 && <p className="pds-hint">Nothing has changed yet.</p>}
          <ol className="grid gap-3">
            {deck?.activity.map((entry) => (
              <li key={entry.id}>
                <p>{entry.summary}</p>
                <p className="pds-hint break-words">
                  {describe(entry.by)} · {formatTime(entry.at)}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  )
}

function AddNote({ onAdded }: { onAdded: () => Promise<void> }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await runCommand('notes_add', { text })
      setText('')
      await onAdded()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <label htmlFor="note" className="pds-label">
        New note
      </label>
      <textarea
        id="note"
        className="pds-input pds-textarea"
        rows={3}
        maxLength={4000}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {error && (
        <p className="pds-alert" role="alert">
          {error}
        </p>
      )}
      <button
        className="pds-button justify-self-start"
        type="submit"
        disabled={saving || !text.trim()}
      >
        {saving ? 'Adding…' : 'Add note'}
      </button>
    </form>
  )
}

mount(<App />)
