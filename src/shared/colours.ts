/**
 * Colours for telling things apart. The first five are also used for status, so prefer teal, violet
 * and pink. Each is a design token, so themes and dark mode apply.
 */
export const LABEL_COLOURS = [
  'grey',
  'blue',
  'green',
  'amber',
  'red',
  'teal',
  'violet',
  'pink',
] as const
export type LabelColour = (typeof LABEL_COLOURS)[number]
