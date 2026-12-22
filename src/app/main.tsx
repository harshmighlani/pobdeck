import { Clock, Pencil, Plus, Search, Settings2, type LucideIcon } from 'lucide-react'
import { Boundary } from './boundary.js'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { todayIn } from '../shared/dates.js'
import { Empty } from './empty.js'
import { ErrorMessage } from './action.js'
import { runCommand, SignedOutError, type DashboardData, type Settings, type Theme } from './api.js'
import { AppearanceToggle, applyLook, CHOICES, saveAppearance } from './appearance.js'
import { isOwn, isQuiet, onAsked } from './changes.js'
import { DashboardTabs } from './dashboard-tabs.js'
import { Dashboard } from './dashboard.js'
import { DeckContext } from './deck.js'
import { HistoryDialog } from './history.js'
import { mount } from './mount.js'
import { resultTypes, screens } from './modules.js'
import { NewVersion } from './new-version.js'
import { Palette, type Destination, type Result } from './palette.js'
import { SettingsDialog } from './settings-dialog.js'
import { ThemeDialog } from './theme-dialog.js'
import { useHash, useIsPhone } from './window.js'
import { AddWidgetDialog } from './widget-dialogs.js'

const REFRESH_MS = 3000

interface Overview {
  dashboards: DashboardData[]
  settings: Settings
  theme: Theme
}

function App() {
  const [deck, setDeck] = useState<Overview | null>(null)
  const [revision, setRevision] = useState(0)
  const [today, setToday] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [signedOut, setSignedOut] = useState(false)
  const [editing, setEditing] = useState(false)
  const [open, setOpen] = useState<'add' | 'history' | 'settings' | 'theme' | 'palette' | null>(
    null,
  )
  const [result, setResult] = useState<Result | null>(null)
  const [target, setTarget] = useState<string | null>(null)
  const settings = useRef<Settings | null>(null)
  /** The newest changes when the deck was last read. Null before the first time. */
  const seen = useRef<Set<string> | null>(null)
  /** Something typed here has been saved since. */
  const behind = useRef(false)
  const loading = useRef<Promise<void>>(Promise.resolve())
  const waiting = useRef(0)
  const failed = useRef(false)

  const load = useCallback(async () => {
    try {
      // Every change is logged, so if there are no new entries then nothing has changed.
      const { ids } = await runCommand<{ ids: string[] }>('activity_newest')
      const fresh = ids.filter((id) => !seen.current?.has(id))
      if (fresh.some(isOwn)) behind.current = true
      if (!seen.current || !fresh.every(isOwn) || (behind.current && isQuiet())) {
        const overview = await runCommand<Overview>('deck_overview')
        seen.current = new Set(ids)
        behind.current = false
        settings.current = overview.settings
        applyLook({ appearance: overview.settings.appearance, theme: overview.theme })
        setDeck(overview)
        setRevision((value) => value + 1)
      } else if (failed.current) {
        // What each part of the page asked for meanwhile failed too.
        setRevision((value) => value + 1)
      }
      failed.current = false
      // A new day changes what is due, though nobody has changed anything.
      if (settings.current) setToday(todayIn(settings.current, new Date()))
      setLoadError(null)
      setSignedOut(false)
    } catch (error) {
      failed.current = true
      setSignedOut(error instanceof SignedOutError)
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
    const stopListening = onAsked(() => void refresh())
    const refreshIfShown = () => {
      if (!document.hidden && waiting.current === 0) void refresh()
    }
    const timer = setInterval(refreshIfShown, REFRESH_MS)
    // An installed app is often opened from the background, so do not wait for the timer.
    document.addEventListener('visibilitychange', refreshIfShown)
    return () => {
      stopListening()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfShown)
    }
  }, [refresh])

  const context = useMemo(() => ({ revision, today, refresh }), [revision, today, refresh])
  const close = () => setOpen(null)
  const targetShown = useCallback(() => setTarget(null), [])

  const loaded = deck !== null
  useEffect(() => {
    if (!loaded) return
    const handle = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return
      if (event.altKey || event.shiftKey) return
      event.preventDefault()
      if (!document.querySelector('dialog[open]')) setOpen('palette')
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [loaded])
  const hash = useHash()
  const phone = useIsPhone()
  const [, screenName, path = ''] = hash.split('/')
  const screen = screens.find(({ name }) => name === screenName)
  const Screen = screen?.component
  const dashboard = screen
    ? undefined
    : (deck?.dashboards.find(({ id }) => id === hash) ?? deck?.dashboards[0])

  const name = deck?.settings.name
  const place = screen?.title ?? dashboard?.name
  useEffect(() => {
    if (name) document.title = place ? `${place} · ${name}` : name
  }, [name, place])

  function openResult(found: Result) {
    if (found.type === 'dashboard') window.location.hash = found.id
    else if (found.type === 'theme') setOpen('theme')
    else if (resultTypes[found.type]?.address) {
      window.location.hash = resultTypes[found.type]!.address!(found.id)
    } else if (found.type === 'widget') {
      const home = deck?.dashboards.find(({ widgets }) => widgets.some(({ id }) => id === found.id))
      if (!home) return
      window.location.hash = home.id
      setTarget(found.id)
    } else setResult(found)
  }

  const page = (label: string, address: string): Destination => ({
    label,
    id: address,
    kind: 'Page',
    go: () => (window.location.hash = address),
  })
  const action = (label: string, go: () => void): Destination => ({
    id: label,
    label,
    kind: 'Action',
    go,
  })
  const destinations = (deck: Overview): Destination[] => [
    ...deck.dashboards.map(({ id, name }) => page(name, id)),
    ...screens.map(({ name, title }) => page(title, `/${name}`)),
    ...(dashboard
      ? [
          action('Add widget', () => setOpen('add')),
          action(editing ? 'Finish editing dashboard' : 'Edit dashboard', () =>
            setEditing(!editing),
          ),
        ]
      : []),
    action('History', () => setOpen('history')),
    action('Settings', () => setOpen('settings')),
    action('Theme', () => setOpen('theme')),
    ...CHOICES.filter(([value]) => value !== deck.settings.appearance).map(([value, label]) =>
      action(`Appearance: ${label}`, () => {
        saveAppearance(deck.settings, value).then(refresh, (failure: Error) =>
          setLoadError(failure.message),
        )
      }),
    ),
  ]
  const ResultDialog = result && resultTypes[result.type]?.dialog

  return (
    <DeckContext value={context}>
      <main className="deck-app" data-wide={screen?.wide}>
        <header className="deck-app-header flex flex-wrap items-center justify-between gap-4">
          <h1 className="deck-page-title">{name}</h1>
          {deck && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="pds-button pds-button-outline deck-header-button"
                aria-keyshortcuts="Control+K Meta+K"
                title="Search (Ctrl+K or ⌘K)"
                onClick={() => setOpen('palette')}
              >
                <HeaderLabel icon={Search}>Search</HeaderLabel>
              </button>
              {/* Phones have this under Settings, to leave room for the page. */}
              {!phone && <AppearanceToggle settings={deck.settings} refresh={refresh} />}
              <button
                type="button"
                className="pds-button pds-button-outline deck-header-button"
                title="History"
                onClick={() => setOpen('history')}
              >
                <HeaderLabel icon={Clock}>History</HeaderLabel>
              </button>
              <button
                type="button"
                className="pds-button pds-button-outline deck-header-button"
                title="Settings"
                onClick={() => setOpen('settings')}
              >
                <HeaderLabel icon={Settings2}>Settings</HeaderLabel>
              </button>
              {dashboard && (
                <button
                  type="button"
                  className={`pds-button pds-button-outline ${editing ? '' : 'deck-header-button'}`}
                  title={editing ? undefined : 'Edit dashboard'}
                  onClick={() => setEditing(!editing)}
                >
                  {editing ? 'Done' : <HeaderLabel icon={Pencil}>Edit dashboard</HeaderLabel>}
                </button>
              )}
              {dashboard && editing && (
                <button
                  type="button"
                  className="pds-button pds-button-outline"
                  onClick={() => setOpen('theme')}
                >
                  Theme
                </button>
              )}
              {dashboard && (
                <button
                  type="button"
                  className="pds-button pds-button-primary deck-header-button"
                  title="Add widget"
                  onClick={() => setOpen('add')}
                >
                  <HeaderLabel icon={Plus}>Add widget</HeaderLabel>
                </button>
              )}
            </div>
          )}
        </header>

        <ErrorMessage error={loadError} />
        {signedOut && (
          // An installed app has no reload button, and loading the page is what leads to sign-in.
          <button
            type="button"
            className="pds-button pds-button-primary justify-self-start"
            onClick={() => window.location.reload()}
          >
            Sign in
          </button>
        )}
        {deck && (
          <DashboardTabs
            dashboards={deck.dashboards}
            current={dashboard}
            screen={screen?.name}
            editing={editing && !screen}
          />
        )}
        {deck && Screen && (
          <Boundary key={screen?.name}>
            <Screen path={path} />
          </Boundary>
        )}
        {dashboard?.widgets.length === 0 && (
          <Empty title="This dashboard is empty">
            Add a widget here, or ask an agent to build one. The address to give an agent is under
            Settings.
          </Empty>
        )}
        {deck && dashboard && (
          <Dashboard
            key={dashboard.id}
            widgets={dashboard.widgets}
            dashboards={deck.dashboards}
            layout={phone ? 'phone' : 'desktop'}
            editing={editing}
            target={target}
            onShown={targetShown}
          />
        )}
      </main>
      <NewVersion />
      {open === 'add' && dashboard && <AddWidgetDialog dashboard={dashboard.id} onClose={close} />}
      {open === 'theme' && deck && <ThemeDialog settings={deck.settings} onClose={close} />}
      {open === 'settings' && deck && <SettingsDialog settings={deck.settings} onClose={close} />}
      {open === 'history' && <HistoryDialog onClose={close} />}
      {open === 'palette' && deck && (
        <Palette destinations={destinations(deck)} openResult={openResult} onClose={close} />
      )}
      {ResultDialog && <ResultDialog id={result.id} onClose={() => setResult(null)} />}
    </DeckContext>
  )
}

/** Words where there is room, and an icon with the same name on a phone. */
function HeaderLabel({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <>
      <Icon aria-hidden="true" className="md:hidden" />
      <span className="max-md:sr-only">{children}</span>
    </>
  )
}

mount(<App />)
