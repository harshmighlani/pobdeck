import { useState, type FormEvent, type ReactNode } from 'react'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type DashboardInfo, type Widget, type WidgetType } from './api.js'
import { useCommand, useDeck } from './deck.js'
import { Dialog } from './dialog.js'
import { initialValue, SettingsFields } from './settings-form.js'

const useWidgetTypes = () => useCommand<{ types: WidgetType[] }>('widget_types')

export function AddWidgetDialog({
  dashboard,
  onClose,
}: {
  dashboard: string
  onClose: () => void
}) {
  const { data, error } = useWidgetTypes()
  const [chosen, setChosen] = useState<WidgetType | null>(null)

  return (
    <Dialog title={chosen ? `Add ${chosen.title.toLowerCase()}` : 'Add a widget'} onClose={onClose}>
      {(close) =>
        chosen ? (
          <WidgetForm
            type={chosen}
            title=""
            settings={initialValue(chosen.settings) as Record<string, unknown>}
            action="Add widget"
            save={(values) =>
              runCommand('widgets_add', { dashboard, widgets: [{ type: chosen.type, ...values }] })
            }
            close={close}
          />
        ) : (
          <>
            <ErrorMessage error={error} />
            <ul className="grid gap-3">
              {data?.types.map((type) => (
                <li key={type.type}>
                  <button type="button" className="deck-choice" onClick={() => setChosen(type)}>
                    <span className="pds-label">{type.title}</span>
                    <span className="pds-hint">{type.description}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )
      }
    </Dialog>
  )
}

export function EditWidgetDialog({
  widget,
  dashboards,
  onClose,
}: {
  widget: Widget
  dashboards: DashboardInfo[]
  onClose: () => void
}) {
  // The version being edited stays fixed, so a change made meanwhile is noticed when saving.
  const [{ id, type: name, version, title, settings, dashboard: home }] = useState(widget)
  const [dashboard, setDashboard] = useState(home)
  const { data, error } = useWidgetTypes()
  const type = data?.types.find((candidate) => candidate.type === name)

  return (
    <Dialog title="Edit widget" onClose={onClose}>
      {(close) => (
        <>
          <ErrorMessage error={error} />
          {data && !type && <p>This widget’s module is no longer part of the deck.</p>}
          {type && (
            <WidgetForm
              type={type}
              title={title}
              settings={settings}
              action="Save"
              save={(values) => runCommand('widget_update', { id, version, dashboard, ...values })}
              close={close}
            >
              {dashboards.length > 1 && (
                <div className="grid gap-2">
                  <label htmlFor="widget-dashboard" className="pds-label">
                    Dashboard
                  </label>
                  <select
                    id="widget-dashboard"
                    className="pds-input"
                    value={dashboard}
                    onChange={(event) => setDashboard(event.target.value)}
                  >
                    {dashboards.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </WidgetForm>
          )}
        </>
      )}
    </Dialog>
  )
}

function WidgetForm(props: {
  type: WidgetType
  title: string
  settings: Record<string, unknown>
  action: string
  save: (values: { title: string; settings: Record<string, unknown> }) => Promise<unknown>
  close: () => void
  /** Extra fields, shown last. */
  children?: ReactNode
}) {
  const [title, setTitle] = useState(props.title)
  const [settings, setSettings] = useState(props.settings)
  const { refresh } = useDeck()
  const { busy, error, run } = useAction()

  function submit(event: FormEvent) {
    event.preventDefault()
    void run(async () => {
      await props.save({ title, settings })
      await refresh()
      props.close()
    })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <label htmlFor="widget-title" className="pds-label">
          Title
        </label>
        <input
          id="widget-title"
          className="pds-input"
          maxLength={100}
          value={title}
          aria-describedby="widget-title-hint"
          onChange={(event) => setTitle(event.target.value)}
        />
        <p id="widget-title-hint" className="pds-hint">
          Shown above the widget. Leave empty for none.
        </p>
      </div>
      <SettingsFields schema={props.type.settings} values={settings} onChange={setSettings} />
      {props.children}
      <ErrorMessage error={error} />
      <button
        type="submit"
        className="pds-button pds-button-primary justify-self-start"
        disabled={busy}
      >
        {busy ? 'Saving…' : props.action}
      </button>
    </form>
  )
}
