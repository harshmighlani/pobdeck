import { ErrorMessage, useAction } from './action.js'
import { runCommand, type Appearance, type Settings } from './api.js'

const STORAGE_KEY = 'pobdeck-appearance'
const CHOICES: [Appearance, string][] = [
  ['system', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

const deviceIsDark = window.matchMedia('(prefers-color-scheme: dark)')
let current: Appearance = 'system'

function paint() {
  const dark = current === 'dark' || (current === 'system' && deviceIsDark.matches)
  document.documentElement.classList.toggle('dark', dark)
}

export function applyAppearance(appearance: Appearance) {
  current = appearance
  // The deck holds the real setting. This copy avoids a flash of the wrong one on the next visit.
  try {
    localStorage.setItem(STORAGE_KEY, appearance)
  } catch {
    // Storage can be blocked. The setting still loads from the deck.
  }
  paint()
}

/** Shows the last known appearance until the deck's settings load. */
export function startAppearance() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') current = saved
  } catch {
    // As above.
  }
  deviceIsDark.addEventListener('change', paint)
  paint()
}

export function AppearanceToggle({
  settings,
  refresh,
}: {
  settings: Settings
  refresh: () => Promise<void>
}) {
  const { busy, error, run } = useAction()

  const choose = (appearance: Appearance) =>
    run(async () => {
      applyAppearance(appearance)
      try {
        await runCommand('settings_update', { version: settings.version, appearance })
      } catch (failure) {
        applyAppearance(settings.appearance)
        throw failure
      }
      await refresh()
    })

  return (
    <div className="grid gap-2">
      <div role="group" aria-label="Appearance" className="flex gap-1">
        {CHOICES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className="pds-button pds-button-sm pds-button-toggle"
            aria-pressed={settings.appearance === value}
            onClick={() => {
              if (!busy && settings.appearance !== value) void choose(value)
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <ErrorMessage error={error} />
    </div>
  )
}
