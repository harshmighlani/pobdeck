import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type DashboardData, type DashboardInfo } from './api.js'
import { useDeck } from './deck.js'
import { Dialog } from './dialog.js'
import { screens } from './modules.js'

export function DashboardTabs({
  dashboards,
  current,
  screen,
  editing,
}: {
  dashboards: DashboardData[]
  current: DashboardData | undefined
  /** The name of the module page being shown, in place of a dashboard. */
  screen: string | undefined
  editing: boolean
}) {
  const [naming, setNaming] = useState<'add' | 'rename' | null>(null)
  const [deleting, setDeleting] = useState<DashboardData | null>(null)

  // On a phone these are one row that scrolls, so bring the current one into it.
  const list = useRef<HTMLUListElement>(null)
  const page = screen ?? current?.id
  useEffect(() => {
    const row = list.current
    const chosen = row?.querySelector<HTMLElement>('[aria-current]')
    if (!row || !chosen) return
    const from = chosen.getBoundingClientRect().left - row.getBoundingClientRect().left
    row.scrollLeft += from - (row.clientWidth - chosen.offsetWidth) / 2
  }, [page])

  if (dashboards.length + screens.length === 1 && !editing) return null

  return (
    <>
      <div className="deck-app-tabs flex flex-wrap items-center gap-2">
        <nav aria-label="Pages" className="min-w-0">
          <ul ref={list} className="deck-tabs">
            {dashboards.map(({ id, name }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="pds-button deck-toggle"
                  aria-current={id === current?.id ? 'page' : undefined}
                >
                  {name}
                </a>
              </li>
            ))}
            {screens.map(({ name, title }) => (
              <li key={name}>
                <a
                  href={`#/${name}`}
                  className="pds-button deck-toggle"
                  aria-current={name === screen ? 'page' : undefined}
                >
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {editing && (
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="pds-button pds-button-sm pds-button-outline"
              onClick={() => setNaming('add')}
            >
              Add dashboard
            </button>
            {current && (
              <button
                type="button"
                className="pds-button pds-button-sm"
                onClick={() => setNaming('rename')}
              >
                Rename
              </button>
            )}
            {current && (
              <button
                type="button"
                className="pds-button pds-button-sm"
                aria-label={`Delete the ${current.name} dashboard`}
                onClick={() => setDeleting(current)}
              >
                Delete
              </button>
            )}
          </div>
        )}
      </div>
      {deleting && (
        <DeleteDialog
          dashboard={deleting}
          isOnly={dashboards.length === 1}
          onClose={() => setDeleting(null)}
        />
      )}
      {naming && (
        <NameDialog
          dashboard={naming === 'rename' ? current : undefined}
          onClose={() => setNaming(null)}
        />
      )}
    </>
  )
}

function DeleteDialog({
  dashboard: { id, version, name, widgets },
  isOnly,
  onClose,
}: {
  dashboard: DashboardData
  isOnly: boolean
  onClose: () => void
}) {
  // Deleting it can leave only one, which must not change what this says as it closes.
  const [refused] = useState(isOnly)
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const count = widgets.length === 1 ? 'its widget' : `its ${widgets.length} widgets`

  const remove = (close: () => void) =>
    run(async () => {
      await runCommand('dashboard_edit', { action: 'delete', id, version })
      close()
      await refresh()
    })

  return (
    <Dialog title={`Delete ${name}?`} onClose={onClose}>
      {(close) =>
        refused ? (
          <p>
            This is your only dashboard, and a deck needs at least one. Add another first, then you
            can delete this.
          </p>
        ) : (
          <div className="grid gap-4">
            <p>
              The dashboard{widgets.length > 0 && ` and ${count}`} will move to the trash. You can
              put it back from History.
            </p>
            <p className="pds-hint">
              Your notes, tasks, habits, events, pictures and tracked items are kept.
            </p>
            <ErrorMessage error={error} />
            <div className="flex flex-wrap gap-2">
              <button type="button" className="pds-button pds-button-outline" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="pds-button pds-button-destructive"
                disabled={busy}
                onClick={() => void remove(close)}
              >
                {busy ? 'Deleting…' : 'Delete dashboard'}
              </button>
            </div>
          </div>
        )
      }
    </Dialog>
  )
}

function NameDialog({
  dashboard: opened,
  onClose,
}: {
  dashboard: DashboardInfo | undefined
  onClose: () => void
}) {
  // The version being renamed stays fixed, so a change made meanwhile is noticed when saving.
  const [dashboard] = useState(opened)
  const [name, setName] = useState(dashboard?.name ?? '')
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()

  function submit(event: FormEvent, close: () => void) {
    event.preventDefault()
    if (name === dashboard?.name) return close()
    void run(async () => {
      if (dashboard) {
        const { id, version } = dashboard
        await runCommand('dashboard_edit', { action: 'update', id, version, name })
        await refresh()
      } else {
        const added = await runCommand<{ dashboard: DashboardInfo }>('dashboard_edit', {
          action: 'add',
          name,
        })
        await refresh()
        window.location.hash = added.dashboard.id
      }
      close()
    })
  }

  return (
    <Dialog title={dashboard ? 'Rename dashboard' : 'Add a dashboard'} onClose={onClose}>
      {(close) => (
        <form onSubmit={(event) => submit(event, close)} className="grid gap-4">
          <div className="grid gap-2">
            <label htmlFor="dashboard-name" className="pds-label">
              Name
            </label>
            <input
              id="dashboard-name"
              className="pds-input"
              required
              maxLength={50}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <ErrorMessage error={error} />
          <button
            type="submit"
            className="pds-button pds-button-primary justify-self-start"
            disabled={busy}
          >
            {busy ? 'Saving…' : dashboard ? 'Rename' : 'Add dashboard'}
          </button>
        </form>
      )}
    </Dialog>
  )
}
