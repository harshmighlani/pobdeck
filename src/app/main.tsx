import { useCallback, useEffect, useRef, useState } from 'react'
import { ErrorMessage } from './action.js'
import { runCommand, type Activity, type Note, type Settings, type TrashItem } from './api.js'
import { AppearanceToggle, applyAppearance } from './appearance.js'
import { ActivityEntry, TrashEntry } from './history.js'
import { mount } from './mount.js'
import { AddNote, NoteCard } from './notes.js'

const REFRESH_MS = 3000

interface Deck {
  noteCount: number
  trashCount: number
  notes: Note[]
  activity: Activity[]
  trash: TrashItem[]
  settings: Settings
}

function App() {
  const [deck, setDeck] = useState<Deck | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const latestRequest = useRef(0)
  const shownActivity = useRef<string | null | undefined>(undefined)

  const refresh = useCallback(async () => {
    const request = ++latestRequest.current
    try {
      const { activity } = await runCommand<Pick<Deck, 'activity'>>('activity_list', { limit: 20 })
      // Every change is logged, so if the newest entry is the same then so is everything else.
      const newest = activity[0]?.id ?? null
      if (newest !== shownActivity.current) {
        const [overview, trash] = await Promise.all([
          runCommand<Omit<Deck, 'activity' | 'trash'>>('deck_overview', {
            limit: 20,
          }),
          runCommand<{ items: TrashItem[] }>('trash_list', { limit: 20 }),
        ])
        if (request !== latestRequest.current) return
        shownActivity.current = newest
        applyAppearance(overview.settings.appearance)
        setDeck({ ...overview, activity, trash: trash.items })
      }
      if (request === latestRequest.current) setLoadError(null)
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
          <p className="pds-hint mt-2">
            Change notes here, or ask an agent to over MCP. Changes can be undone.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          {deck && <AppearanceToggle settings={deck.settings} refresh={refresh} />}
          <div className="pds-panel min-w-32">
            <p className="pds-label">Notes</p>
            <p className="pds-metric">{deck?.noteCount ?? '–'}</p>
          </div>
        </div>
      </header>

      <ErrorMessage error={loadError} />

      <div className="grid items-start gap-6 md:grid-cols-[3fr_2fr]">
        <div className="grid gap-6">
          <section className="pds-card grid gap-6" aria-labelledby="notes-title">
            <h2 id="notes-title" className="pds-card-title">
              Notes
            </h2>
            <AddNote refresh={refresh} />
            {deck?.notes.length === 0 && <p className="pds-hint">No notes yet.</p>}
            <ul className="grid gap-3">
              {deck?.notes.map((note) => (
                <NoteCard key={note.id} note={note} refresh={refresh} />
              ))}
            </ul>
          </section>

          <section className="pds-card grid gap-4" aria-labelledby="trash-title">
            <h2 id="trash-title" className="pds-card-title">
              Trash{deck && deck.trashCount > 0 && ` (${deck.trashCount})`}
            </h2>
            {deck?.trash.length === 0 && <p className="pds-hint">The trash is empty.</p>}
            <ul className="grid gap-4">
              {deck?.trash.map((item) => (
                <TrashEntry key={item.id} item={item} refresh={refresh} />
              ))}
            </ul>
          </section>
        </div>

        <section className="pds-card grid gap-4" aria-labelledby="activity-title">
          <h2 id="activity-title" className="pds-card-title">
            Activity
          </h2>
          {deck?.activity.length === 0 && <p className="pds-hint">Nothing has changed yet.</p>}
          <ol className="grid gap-6">
            {deck?.activity.map((entry) => (
              <ActivityEntry key={entry.id} entry={entry} refresh={refresh} />
            ))}
          </ol>
        </section>
      </div>
    </main>
  )
}

mount(<App />)
