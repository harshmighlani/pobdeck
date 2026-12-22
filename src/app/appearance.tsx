import type { ColourName, Colours } from '../shared/theme.js'
import { ErrorMessage, useAction } from './action.js'
import { runCommand, type Appearance, type Settings, type Theme } from './api.js'

interface Look {
  appearance: Appearance
  theme: Pick<Theme, 'id' | 'corners' | 'light' | 'dark'>
}

const STORAGE_KEY = 'pobdeck-look'
export const CHOICES: [Appearance, string][] = [
  ['system', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark'],
]

/** The design tokens that each theme colour sets. */
const TOKENS: Record<ColourName, string[]> = {
  background: ['background'],
  surface: ['surface', 'surface-raised'],
  panel: ['panel', 'selected'],
  text: ['foreground'],
  secondaryText: ['muted-foreground', 'input-border', 'disabled-foreground'],
  primary: ['primary', 'ring'],
  primaryText: ['primary-foreground'],
  border: ['border'],
}
/** Tokens mixed from two theme colours: the first, with some of the second. */
const MIXED: [string, ColourName, ColourName, number][] = [
  ['hover', 'surface', 'text', 8],
  ['active', 'surface', 'text', 14],
  ['disabled', 'surface', 'text', 6],
  ['panel-emphasis', 'panel', 'text', 8],
  ['primary-hover', 'primary', 'text', 12],
  ['primary-active', 'primary', 'text', 22],
]

const deviceIsDark = window.matchMedia('(prefers-color-scheme: dark)')
let look: Look = { appearance: 'system', theme: { id: 'fun' } }

/** The design tokens for a custom theme's colours. */
export function tokensFor(colours: Colours): [name: string, value: string][] {
  return [
    ...Object.entries(TOKENS).flatMap(([name, tokens]) =>
      tokens.map((token): [string, string] => [`--pds-${token}`, colours[name as ColourName]]),
    ),
    ...MIXED.map(([token, base, other, amount]): [string, string] => [
      `--pds-${token}`,
      `color-mix(in srgb, ${colours[base]}, ${colours[other]} ${amount}%)`,
    ]),
  ]
}

/** The colours of a theme as it looks now, for a new theme to start from. */
export function coloursOf(theme: Pick<Theme, 'id' | 'light' | 'dark'>, mode: 'light' | 'dark') {
  const own = theme[mode]
  if (own) return own
  const sample = document.createElement('div')
  sample.dataset.theme = theme.id
  sample.classList.toggle('dark', mode === 'dark')
  sample.hidden = true
  document.body.append(sample)
  const style = getComputedStyle(sample)
  // A canvas turns any CSS colour into #rrggbb.
  const canvas = document.createElement('canvas').getContext('2d')!
  const colours = Object.fromEntries(
    Object.entries(TOKENS).map(([name, [token]]) => {
      canvas.fillStyle = style.getPropertyValue(`--pds-${token}`)
      return [name, canvas.fillStyle]
    }),
  ) as Colours
  sample.remove()
  return colours
}

function paint() {
  const root = document.documentElement
  const { appearance, theme } = look
  const dark = appearance === 'dark' || (appearance === 'system' && deviceIsDark.matches)
  root.classList.toggle('dark', dark)
  const colours = dark ? theme.dark : theme.light
  // Custom themes build on Fun and replace its colours.
  root.dataset.theme = colours ? 'fun' : theme.id
  root.dataset.corners = theme.corners ?? 'round'
  root.removeAttribute('style')
  if (colours) {
    for (const [token, value] of tokensFor(colours)) root.style.setProperty(token, value)
  }
  // Colours the bars that the phone or browser draws around the page.
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(document.body).backgroundColor)
}

export function applyLook(next: Look) {
  look = next
  // The deck holds the real settings. This copy avoids a flash of the wrong look on the next visit.
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Storage can be blocked. The look still loads from the deck.
  }
  paint()
}

/** Shows the last known look until the deck loads. */
export function startLook() {
  deviceIsDark.addEventListener('change', paint)
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Look | null
    if (saved?.theme.id) look = saved
  } catch {
    // Missing or unreadable, so use the default.
  }
  paint()
}

/** Shows the change at once, and takes it back if it cannot be saved. */
export async function saveAppearance({ version }: Settings, appearance: Appearance) {
  const before = look
  applyLook({ ...look, appearance })
  try {
    await runCommand('settings_update', { version, appearance })
  } catch (failure) {
    applyLook(before)
    throw failure
  }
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
      await saveAppearance(settings, appearance)
      await refresh()
    })

  return (
    <div className="grid gap-2">
      <div role="group" aria-label="Appearance" className="flex gap-1">
        {CHOICES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className="pds-button pds-button-sm deck-toggle"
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
