/** The colours a custom theme sets, for light and again for dark. The rest follow from these. */
export const THEME_COLOURS = {
  background: 'Behind the widgets.',
  surface: 'Widgets and dialogs.',
  panel: 'Boxes inside widgets, and selected buttons.',
  text: 'Main text.',
  secondaryText: 'Hints, and the edges of input boxes.',
  primary: 'Main buttons, tick boxes and the focus outline.',
  primaryText: 'Text on main buttons.',
  border: 'Edges of widgets.',
} as const

export type ColourName = keyof typeof THEME_COLOURS
export type Colours = Record<ColourName, string>
export type Corners = 'round' | 'square'

export interface CustomTheme {
  name: string
  corners: Corners
  light: Colours
  dark: Colours
}

/** Themes that come with the deck. Their values are in `tokens.css`. */
export const BUILT_IN_THEMES = [
  { id: 'fun', name: 'Fun' },
  { id: 'corporate', name: 'Corporate' },
] as const

/** Pairs that must stay readable, with the contrast ratio that WCAG AA asks for. */
const CONTRAST: [ColourName, ColourName[], number][] = [
  ['text', ['background', 'surface', 'panel'], 4.5],
  ['secondaryText', ['background', 'surface', 'panel'], 4.5],
  ['primaryText', ['primary'], 4.5],
  ['primary', ['background', 'surface'], 3],
]

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The WCAG contrast ratio of two `#rrggbb` colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (light + 0.05) / (dark + 0.05)
}

export interface ContrastProblem {
  front: ColourName
  back: ColourName
  ratio: number
  needed: number
}

/** Each pair of colours that would be hard to read. */
export function contrastProblems(colours: Colours): ContrastProblem[] {
  return CONTRAST.flatMap(([front, backs, needed]) =>
    backs.flatMap((back) => {
      const ratio = contrast(colours[front], colours[back])
      // Round down, so a near miss does not look like a pass.
      const shown = Math.floor(ratio * 100) / 100
      return ratio < needed ? [{ front, back, ratio: shown, needed }] : []
    }),
  )
}
