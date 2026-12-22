import { useState, type FormEvent } from 'react'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type DashboardInfo } from './api.js'
import { useDeck } from './deck.js'
import { Dialog } from './dialog.js'
import { screens } from './modules.js'

export function DashboardTabs({
  dashboards,
  current,
  screen,
  editing,
}: {
  dashboards: DashboardInfo[]
  current: DashboardInfo | undefined
  /** The name of the module page being shown, in place of a dashboard. */
  screen: string | undefined
  editing: boolean
}) {
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()
  const [naming, setNaming] = useState<'add' | 'rename' | null>(null)

  if (dashboards.length + screens.length === 1 && !editing) return null

  const remove = (dashboard: DashboardInfo) =>
    run(async () => {
      await runCommand('dashboard_edit', {
        action: 'delete',
        id: dashboard.id,
        version: dashboard.version,
      })
      await refresh()
    })

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Pages">
          <ul className="flex flex-wrap gap-1">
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
            {current && dashboards.length > 1 && (
              <button
                type="button"
                className="pds-button pds-button-sm"
                aria-label={`Delete the ${current.name} dashboard`}
                disabled={busy}
                onClick={() => void remove(current)}
              >
                Delete
              </button>
            )}
          </div>
        )}
      </div>
      <ErrorMessage error={error} />
      {naming && (
        <NameDialog
          dashboard={naming === 'rename' ? current : undefined}
          onClose={() => setNaming(null)}
        />
      )}
    </>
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
