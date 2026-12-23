import { anyRecord } from '../modules.js'
import { modules } from '../registry.js'
import { dashboardType } from './dashboards.js'
import { CommandError } from './errors.js'
import { agentEmailType, settingsType } from './settings.js'
import type { RecordType } from './store.js'
import { themeType } from './themes.js'
import { widgetType } from './widgets.js'

/** Every kind of record the deck keeps. Undo and trash work for anything in this list. */
export const recordTypes: readonly RecordType[] = [
  anyRecord(settingsType),
  anyRecord(agentEmailType),
  anyRecord(dashboardType),
  anyRecord(widgetType),
  anyRecord(themeType),
  ...modules.flatMap((module) => module.recordTypes ?? []),
]

export function recordType(name: string): RecordType {
  const type = recordTypes.find((candidate) => candidate.name === name)
  if (!type) throw new CommandError('not_found', `This deck no longer has a module for ${name}.`)
  return type
}
