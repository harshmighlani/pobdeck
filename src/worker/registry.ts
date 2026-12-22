import type { DeckModule, WidgetType } from './modules.js'

/** Every folder in `src/modules` with a `module.ts` is part of the deck. */
export const modules: readonly DeckModule[] = Object.values(
  import.meta.glob<DeckModule>('../modules/*/module.ts', { eager: true, import: 'default' }),
)

export const widgetTypes: readonly WidgetType[] = modules.flatMap((module) => module.widgets ?? [])

export const findWidgetType = (type: string) =>
  widgetTypes.find((candidate) => candidate.type === type)
