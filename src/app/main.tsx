import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ErrorMessage } from './action.js'
import { runCommand, type Activity, type Settings, type Widget } from './api.js'
import { AppearanceToggle, applyAppearance } from './appearance.js'
import { Dashboard } from './dashboard.js'
import { DeckContext } from './deck.js'
import { HistoryDialog } from './history.js'
import { mount } from './mount.js'
import { AddWidgetDialog } from './widget-dialogs.js'

const REFRESH_MS = 3000

interface Overview {
  widgets: Widget[]
  settings: Settings
}

function App() {
  const [deck, setDeck] = useState<Overview | null>(null)
  const [revision, setRevision] = useState(0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState<'add' | 'history' | null>(null)
  const shownActivity = useRef<string | null | undefined>(undefined)
  const loading = useRef<Promise<void>>(Promise.resolve())
  const waiting = useRef(0)

  const load = useCallback(async () => {
    try {
      const { activity } = await runCommand<{ activity: Activity[] }>('activity_list', { limit: 1 })
      // Every change is logged, so if the newest entry is the same then so is everything else.
      const newest = activity[0]?.id ?? null
      if (newest !== shownActivity.current) {
        const overview = await runCommand<Overview>('deck_overview')
        shownActivity.current = newest
        applyAppearance(overview.settings.appearance)
        setDeck(overview)
        setRevision((value) => value + 1)
      }
      setLoadError(null)
    } catch (error) {
      setLoadError((error as Error).message)
    }
  }, [])

  // One load at a time, so an older answer cannot replace a newer one.
  const refresh = useCallback(() => {
    waiting.current++
    loading.current = loading.current.then(load).finally(() => waiting.current--)
    return loading.current
  }, [load])

  useEffect(() => {
    void refresh()
    const timer = setInterval(() => {
      if (!document.hidden && waiting.current === 0) void refresh()
    }, REFRESH_MS)
    return () => clearInterval(timer)
  }, [refresh])

  const context = useMemo(() => ({ revision, refresh }), [revision, refresh])
  const close = () => setOpen(null)

  return (
    <DeckContext value={context}>
      <main className="mx-auto grid max-w-7xl gap-6 p-4 sm:p-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="pds-page-title">POBdeck</h1>
          {deck && (
            <div className="flex flex-wrap items-center gap-2">
              <AppearanceToggle settings={deck.settings} refresh={refresh} />
              <button
                type="button"
                className="pds-button pds-button-outline"
                onClick={() => setOpen('history')}
              >
                History
              </button>
              <button
                type="button"
                className="pds-button pds-button-outline"
                aria-pressed={editing}
                onClick={() => setEditing(!editing)}
              >
                {editing ? 'Done' : 'Edit dashboard'}
              </button>
              <button
                type="button"
                className="pds-button pds-button-primary"
                onClick={() => setOpen('add')}
              >
                Add widget
              </button>
            </div>
          )}
        </header>

        <ErrorMessage error={loadError} />
        {deck?.widgets.length === 0 && (
          <p className="pds-card">
            This dashboard is empty. Add a widget here, or ask an agent to build one over MCP.
          </p>
        )}
        {deck && <Dashboard widgets={deck.widgets} editing={editing} />}
      </main>
      {open === 'add' && <AddWidgetDialog onClose={close} />}
      {open === 'history' && <HistoryDialog onClose={close} />}
    </DeckContext>
  )
}

mount(<App />)
