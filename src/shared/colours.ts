/** Colours for telling things apart. Each is a design token, so themes and dark mode apply. */
export const LABEL_COLOURS = ['grey', 'blue', 'green', 'amber', 'red'] as const
export type LabelColour = (typeof LABEL_COLOURS)[number]
