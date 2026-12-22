import type { ColourName } from '../shared/theme.js'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type Settings, type Theme } from './api.js'
import { useCommand, useDeck } from './deck.js'
import { Dialog } from './dialog.js'

const SWATCHES: ColourName[] = ['background', 'surface', 'panel', 'text', 'primary']

export function ThemeDialog({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  const { refresh } = useDeck()
  const { data, error: loadError } = useCommand<{ themes: Theme[] }>('themes_list')
  const { busy, error, run } = useAction()

  const act = (command: string, input: object) =>
    run(async () => {
      await runCommand(command, input)
      await refresh()
    })

  return (
    <Dialog title="Theme" onClose={onClose}>
      {() => (
        <>
          <ErrorMessage error={loadError ?? error} />
          <ul className="grid gap-3">
            {data?.themes.map((theme) => {
              const inUse = settings.theme === theme.id
              return (
                <li key={theme.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    className="deck-choice"
                    aria-pressed={inUse}
                    onClick={() => {
                      if (busy || inUse) return
                      void act('settings_update', { version: settings.version, theme: theme.id })
                    }}
                  >
                    <span className="pds-label">
                      {theme.name}
                      {inUse && ' (in use)'}
                    </span>
                    {theme.light && theme.dark && (
                      <span className="flex flex-wrap gap-3" aria-hidden="true">
                        {[theme.light, theme.dark].map((colours, index) => (
                          <span key={index} className="flex">
                            {SWATCHES.map((name) => (
                              <span
                                key={name}
                                className="deck-swatch"
                                style={{ background: colours[name] }}
                              />
                            ))}
                          </span>
                        ))}
                      </span>
                    )}
                  </button>
                  {!theme.builtIn && !inUse && (
                    <button
                      type="button"
                      className="pds-button pds-button-sm"
                      aria-label={`Delete ${theme.name}`}
                      disabled={busy}
                      onClick={() =>
                        void act('theme_edit', {
                          action: 'delete',
                          id: theme.id,
                          version: theme.version,
                        })
                      }
                    >
                      Delete
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="pds-hint">
            To make a new theme, ask an agent. For example: “Make my deck a forest green theme.”
          </p>
        </>
      )}
    </Dialog>
  )
}
