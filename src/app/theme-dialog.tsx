import { useRef, useState } from 'react'
import type { ColourName, CustomTheme } from '../shared/theme.js'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type Settings, type Theme } from './api.js'
import { useCommand, useDeck } from './deck.js'
import { coloursOf } from './appearance.js'
import { Dialog } from './dialog.js'
import { fileName, saveFile } from './save-file.js'
import { readThemeFile, ThemeEditor, themeFile } from './theme-editor.js'

const SWATCHES: ColourName[] = ['background', 'surface', 'panel', 'text', 'primary']

export function ThemeDialog({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  const { refresh } = useDeck()
  const file = useRef<HTMLInputElement>(null)
  const { data, error: loadError } = useCommand<{ themes: Theme[] }>('themes_list')
  const { busy, error, run } = useAction()
  const [editing, setEditing] = useState<{ start: CustomTheme; target?: Theme } | null>(null)

  const act = (command: string, input: object) =>
    run(async () => {
      await runCommand(command, input)
      await refresh()
    })

  const custom = (theme: Theme): CustomTheme => ({
    name: theme.name,
    corners: theme.corners ?? 'round',
    light: coloursOf(theme, 'light'),
    dark: coloursOf(theme, 'dark'),
  })
  const inUse = data?.themes.find(({ id }) => id === settings.theme)
  const open = (file: File | undefined) =>
    file && run(async () => setEditing({ start: readThemeFile(await file.text()) }))

  if (editing) {
    return (
      <ThemeEditor
        {...editing}
        onClose={() => setEditing(null)}
        onSaved={async (id) => {
          // A new theme is made to be used.
          if (!editing.target)
            await runCommand('settings_update', { version: settings.version, theme: id })
          await refresh()
        }}
      />
    )
  }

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
                  {!theme.builtIn && (
                    <>
                      <button
                        type="button"
                        className="pds-button pds-button-sm"
                        aria-label={`Edit ${theme.name}`}
                        onClick={() => setEditing({ start: custom(theme), target: theme })}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="pds-button pds-button-sm"
                        aria-label={`Export ${theme.name}`}
                        onClick={() =>
                          saveFile(
                            `${fileName(theme.name) || 'theme'}.json`,
                            themeFile(custom(theme)),
                          )
                        }
                      >
                        Export
                      </button>
                    </>
                  )}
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
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="pds-button pds-button-primary"
              disabled={!inUse}
              onClick={() => inUse && setEditing({ start: { ...custom(inUse), name: '' } })}
            >
              New theme
            </button>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={({ target }) => {
                void open(target.files?.[0])
                target.value = ''
              }}
            />
            <button
              type="button"
              className="pds-button pds-button-outline"
              onClick={() => file.current?.click()}
            >
              Import a theme
            </button>
          </div>
          <p className="pds-hint">
            A new theme starts from the one in use. You can also ask an agent for one, such as “Make
            my deck a forest green theme.”
          </p>
        </>
      )}
    </Dialog>
  )
}
