import calendar from '../modules/calendar/module.js'
import deck from '../modules/deck/module.js'
import habits from '../modules/habits/module.js'
import images from '../modules/images/module.js'
import notes from '../modules/notes/module.js'
import tasks from '../modules/tasks/module.js'
import tracker from '../modules/tracker/module.js'
import type { DeckModule, WidgetType } from './modules.js'

/** Every folder in `src/modules` with a `module.ts` is part of the deck. */
export const modules: readonly DeckModule[] = [
  calendar,
  deck,
  habits,
  images,
  notes,
  tasks,
  tracker,
]

export const widgetTypes: readonly WidgetType[] = modules.flatMap((module) => module.widgets ?? [])

export const findWidgetType = (type: string) =>
  widgetTypes.find((candidate) => candidate.type === type)
